const PADRAO_ADR = /^docs\/adrs\/\d{5}-[^/]+\.md$/;
const PADRAO_ADR_CITADA = /docs\/adrs\/\d{5}-[^\s)`'"]+\.md/g;

const PADROES_ATRIBUICAO_IA = [
  /^co-authored-by:.*\b(claude|anthropic|copilot|chatgpt|openai|gemini|cursor|codex|devin|aider)\b/im,
  /noreply@anthropic\.com/i,
  /generated with \[?claude code/i,
  /🤖\s*generated with/i,
];

function extrairSecao(corpoPr, titulo) {
  const linhas = (corpoPr || '').split(/\r?\n/);
  const inicio = linhas.findIndex((linha) => linha.trim().toLowerCase() === `## ${titulo}`.toLowerCase());
  if (inicio < 0) return null;
  const fimRelativo = linhas.slice(inicio + 1).findIndex((linha) => /^##\s/.test(linha));
  const fim = fimRelativo < 0 ? linhas.length : inicio + 1 + fimRelativo;
  return linhas.slice(inicio + 1, fim).join('\n');
}

function ehLinhaDeTabelaSemConteudo(linha) {
  if (!linha.startsWith('|')) return false;
  const celulas = linha.split('|').slice(1, -1).map((celula) => celula.trim());
  return celulas.every((celula) => celula === '' || /^:?-{3,}:?$/.test(celula));
}

function conteudoUtil(textoSecao, cabecalhosIgnorados) {
  if (textoSecao == null) return '';
  return textoSecao
    .replace(/<!--[\s\S]*?-->/g, '')
    .split(/\r?\n/)
    .map((linha) => linha.trim())
    .filter((linha) => linha !== '')
    .filter((linha) => !ehLinhaDeTabelaSemConteudo(linha))
    .filter((linha) => !cabecalhosIgnorados.includes(linha.replace(/\s+/g, ' ')))
    .join('\n');
}

const CABECALHO_REQUISITOS = '| Requisito | Incluído / Alterado / Removido | Resumo |';
const CABECALHO_VERIFICACAO = '| ID | Situação | Método | Critério de aceite | Evidência | Resultado |';

function secaoPreenchida(corpoPr, titulo) {
  const util = conteudoUtil(extrairSecao(corpoPr, titulo), [CABECALHO_REQUISITOS, CABECALHO_VERIFICACAO]);
  return util.length > 0;
}

function adrsAlteradas(arquivosDaPr) {
  return arquivosDaPr
    .filter((arquivo) => arquivo.status !== 'removed')
    .map((arquivo) => arquivo.filename)
    .filter((caminho) => PADRAO_ADR.test(caminho));
}

function adrsCitadas(corpoPr) {
  return [...new Set(extrairSecao(corpoPr, 'ADR')?.match(PADRAO_ADR_CITADA) ?? [])];
}

function textosComAtribuicaoIa(textos) {
  return textos.filter(({ texto }) => PADROES_ATRIBUICAO_IA.some((padrao) => padrao.test(texto || '')));
}

function avaliarPr({ corpoPr, arquivosDaPr, issuesLigadas, adrsCitadasExistentes, mensagensDosCommits }) {
  const problemas = [];

  if (issuesLigadas.length === 0) {
    problemas.push('Nenhuma issue ligada: use "Closes #<número>" na seção Issue (SOP DES 006 5.1 e 5.3).');
  }

  const temAdr = adrsAlteradas(arquivosDaPr).length > 0 || adrsCitadasExistentes.length > 0;
  if (!temAdr) {
    problemas.push('Nenhuma ADR: inclua ou altere um arquivo docs/adrs/NNNNN-<resumo>.md, ou cite na seção ADR uma ADR já existente da mesma issue (SOP DES 006 5.5).');
  }

  if (!secaoPreenchida(corpoPr, 'Requisitos afetados')) {
    problemas.push('Seção "Requisitos afetados" vazia: liste os RU incluídos, alterados ou removidos, ou escreva "Nenhum — <justificativa>".');
  }

  if (!secaoPreenchida(corpoPr, 'Verificação')) {
    problemas.push('Seção "Verificação" vazia: uma linha por item verificado (ID, situação, método, critério, evidência, resultado).');
  }

  const comAtribuicao = textosComAtribuicaoIa([
    { origem: 'descrição do PR', texto: corpoPr },
    ...mensagensDosCommits.map(({ sha, mensagem }) => ({ origem: `commit ${sha.slice(0, 7)}`, texto: mensagem })),
  ]);
  for (const { origem } of comAtribuicao) {
    problemas.push(`Atribuição a ferramenta de IA em ${origem}: remova "Co-Authored-By" de IA ou "Generated with ...". A autoria é de quem faz o commit.`);
  }

  return problemas;
}

async function buscarIssuesLigadas(github, owner, repo, numeroPr) {
  const resposta = await github.graphql(
    `query($owner: String!, $repo: String!, $numero: Int!) {
      repository(owner: $owner, name: $repo) {
        pullRequest(number: $numero) { closingIssuesReferences(first: 20) { nodes { number } } }
      }
    }`,
    { owner, repo, numero: numeroPr },
  );
  return resposta.repository.pullRequest.closingIssuesReferences.nodes.map((issue) => issue.number);
}

async function filtrarAdrsExistentes(github, owner, repo, ref, caminhos) {
  const existentes = [];
  for (const caminho of caminhos) {
    try {
      await github.rest.repos.getContent({ owner, repo, path: caminho, ref });
      existentes.push(caminho);
    } catch (erro) {
      if (erro.status !== 404) throw erro;
    }
  }
  return existentes;
}

async function checarPrRastreavel({ github, context, core }) {
  const pr = context.payload.pull_request;
  if (!pr) {
    core.setFailed('Este check roda só em eventos de pull_request.');
    return;
  }

  if (pr.head.ref.startsWith('release/')) {
    core.info(`PR de encerramento da ${pr.head.ref}: isento (SOP DES 006 5.7).`);
    return;
  }

  const { owner, repo } = context.repo;
  const arquivosDaPr = await github.paginate(github.rest.pulls.listFiles, { owner, repo, pull_number: pr.number, per_page: 100 });
  const commits = await github.paginate(github.rest.pulls.listCommits, { owner, repo, pull_number: pr.number, per_page: 100 });
  const issuesLigadas = await buscarIssuesLigadas(github, owner, repo, pr.number);
  const adrsCitadasExistentes = await filtrarAdrsExistentes(github, owner, repo, pr.head.sha, adrsCitadas(pr.body));

  const problemas = avaliarPr({
    corpoPr: pr.body || '',
    arquivosDaPr,
    issuesLigadas,
    adrsCitadasExistentes,
    mensagensDosCommits: commits.map((commit) => ({ sha: commit.sha, mensagem: commit.commit.message })),
  });

  if (problemas.length === 0) {
    core.info('PR rastreável: issue, ADR, requisitos afetados e verificação presentes; sem atribuição a IA.');
    return;
  }

  await core.summary.addHeading('PR não rastreável').addList(problemas).write();
  core.setFailed(problemas.join('\n'));
}

module.exports = checarPrRastreavel;
module.exports.avaliarPr = avaliarPr;
module.exports.extrairSecao = extrairSecao;
module.exports.secaoPreenchida = secaoPreenchida;
module.exports.adrsCitadas = adrsCitadas;

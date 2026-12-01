const ROTULO_VERSAO = 'versao';

function ehIssueDeVersao(issue) {
  return (issue.labels || []).some((rotulo) => (typeof rotulo === 'string' ? rotulo : rotulo.name) === ROTULO_VERSAO);
}

function escolherIssueDeVersao(issuesDoMilestone, issueAdicionada) {
  return issuesDoMilestone
    .filter((issue) => ehIssueDeVersao(issue) && issue.number !== issueAdicionada.number && !issue.pull_request)
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))[0] ?? null;
}

function textoDaAlteracaoDeEscopo(issueAdicionada, dataIso) {
  const data = dataIso.slice(0, 10);
  return `**Alteração de escopo** (CAP, seção 6) — ${data}: entrou na versão #${issueAdicionada.number} — ${issueAdicionada.title}. Reavaliação da Qualidade no CAP.`;
}

async function registrarAlteracaoDeEscopo({ github, context, core }) {
  const issueAdicionada = context.payload.issue;
  if (!issueAdicionada?.milestone || ehIssueDeVersao(issueAdicionada)) return;

  const { owner, repo } = context.repo;
  const issuesDoMilestone = await github.paginate(github.rest.issues.listForRepo, {
    owner, repo, milestone: String(issueAdicionada.milestone.number), state: 'all', per_page: 100,
  });
  const issueDeVersao = escolherIssueDeVersao(issuesDoMilestone, issueAdicionada);
  if (!issueDeVersao) {
    core.info('Milestone sem issue de versão: ainda é planejamento, não alteração de escopo.');
    return;
  }

  await github.rest.issues.createComment({
    owner, repo, issue_number: issueDeVersao.number,
    body: textoDaAlteracaoDeEscopo(issueAdicionada, new Date().toISOString()),
  });
  core.info(`Alteração de escopo registrada na issue de versão #${issueDeVersao.number}.`);
}

module.exports = registrarAlteracaoDeEscopo;
module.exports.escolherIssueDeVersao = escolherIssueDeVersao;
module.exports.textoDaAlteracaoDeEscopo = textoDaAlteracaoDeEscopo;

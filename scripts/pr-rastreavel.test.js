const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { avaliarPr, secaoPreenchida, adrsCitadas } = require('./pr-rastreavel');

const modeloDePr = fs
  .readFileSync(path.join(__dirname, '..', '.github', 'PULL_REQUEST_TEMPLATE.md'), 'utf8')
  .replace(/\r\n/g, '\n');

const prPreenchida = modeloDePr
  .replace(
    '| Requisito | Incluído / Alterado / Removido | Resumo |\n|---|---|---|\n|  |  |  |',
    '| Requisito | Incluído / Alterado / Removido | Resumo |\n|---|---|---|\n| RU-QCS-0042 | Alterado | Login expira por inatividade |',
  )
  .replace(
    '| ID | Situação | Método | Critério de aceite | Evidência | Resultado |\n|---|---|---|---|---|---|\n|  |  |  |  |  |  |',
    '| ID | Situação | Método | Critério de aceite | Evidência | Resultado |\n|---|---|---|---|---|---|\n| RU-QCS-0042 | Alterado | Teste automatizado | Sessão cai após 30 min | SessaoTests | Conforme |',
  );

const entradaValida = {
  corpoPr: prPreenchida,
  arquivosDaPr: [{ filename: 'docs/adrs/00248-sessao-expira.md', status: 'added' }],
  issuesLigadas: [123],
  adrsCitadasExistentes: [],
  mensagensDosCommits: [{ sha: 'abcdef1234', mensagem: 'Expira a sessão por inatividade' }],
};

test('avaliarPr_PrCompleta_NaoApontaProblema', () => {
  assert.deepEqual(avaliarPr(entradaValida), []);
});

test('avaliarPr_ModeloSemPreencher_ApontaIssueAdrRequisitosEVerificacao', () => {
  const problemas = avaliarPr({ ...entradaValida, corpoPr: modeloDePr, arquivosDaPr: [], issuesLigadas: [] });
  assert.equal(problemas.length, 4);
});

test('secaoPreenchida_RequisitosComNenhumJustificado_ContaComoPreenchida', () => {
  const corpo = '## Requisitos afetados\n\nNenhum — correção de texto, sem requisito alterado.\n\n## Verificação\n';
  assert.equal(secaoPreenchida(corpo, 'Requisitos afetados'), true);
});

test('secaoPreenchida_SoComentarioECabecalho_ContaComoVazia', () => {
  const corpo = '## Verificação\n<!-- preencha -->\n| ID | Situação | Método | Critério de aceite | Evidência | Resultado |\n|---|---|---|---|---|---|\n|  |  |  |  |  |  |\n';
  assert.equal(secaoPreenchida(corpo, 'Verificação'), false);
});

test('avaliarPr_AdrDeOutraPrCitadaEExistente_AceitaSemArquivoNovo', () => {
  const problemas = avaliarPr({ ...entradaValida, arquivosDaPr: [], adrsCitadasExistentes: ['docs/adrs/00248-sessao-expira.md'] });
  assert.deepEqual(problemas, []);
});

test('avaliarPr_AdrComQuatroDigitos_NaoContaComoAdr', () => {
  const problemas = avaliarPr({ ...entradaValida, arquivosDaPr: [{ filename: 'docs/adrs/0248-sessao.md', status: 'added' }] });
  assert.equal(problemas.length, 1);
  assert.match(problemas[0], /Nenhuma ADR/);
});

test('avaliarPr_CommitComCoAutoriaDoClaude_Recusa', () => {
  const problemas = avaliarPr({
    ...entradaValida,
    mensagensDosCommits: [{ sha: '1234567890', mensagem: 'Corrige login\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>' }],
  });
  assert.equal(problemas.length, 1);
  assert.match(problemas[0], /commit 1234567/);
});

test('avaliarPr_DescricaoGeradaComClaudeCode_Recusa', () => {
  const problemas = avaliarPr({ ...entradaValida, corpoPr: `${prPreenchida}\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)` });
  assert.equal(problemas.length, 1);
  assert.match(problemas[0], /descrição do PR/);
});

test('avaliarPr_CoAutoriaDePessoa_Aceita', () => {
  const problemas = avaliarPr({
    ...entradaValida,
    mensagensDosCommits: [{ sha: '1234567890', mensagem: 'Pareamento\n\nCo-Authored-By: Elias Nunes <elias@example.com>' }],
  });
  assert.deepEqual(problemas, []);
});

test('adrsCitadas_SecaoAdrComCaminho_ExtraiOCaminho', () => {
  const corpo = '## ADR\n\n- docs/adrs/00248-sessao-expira.md\n\n## Requisitos afetados\n';
  assert.deepEqual(adrsCitadas(corpo), ['docs/adrs/00248-sessao-expira.md']);
});

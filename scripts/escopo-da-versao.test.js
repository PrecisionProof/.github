const test = require('node:test');
const assert = require('node:assert/strict');
const { escolherIssueDeVersao, textoDaAlteracaoDeEscopo } = require('./escopo-da-versao');

const issueDeVersao = { number: 10, title: '[VERSÃO] AWM 2.7.2', labels: [{ name: 'versao' }], created_at: '2026-12-01T10:00:00Z' };
const issueNova = { number: 42, title: '[BUG] Sessão expira cedo', labels: [{ name: 'bug' }], created_at: '2026-12-03T10:00:00Z' };

test('escolherIssueDeVersao_MilestoneComIssueDeVersao_DevolveAIssueDeVersao', () => {
  assert.equal(escolherIssueDeVersao([issueDeVersao, issueNova], issueNova).number, 10);
});

test('escolherIssueDeVersao_MilestoneSemIssueDeVersao_DevolveNulo', () => {
  assert.equal(escolherIssueDeVersao([issueNova], issueNova), null);
});

test('escolherIssueDeVersao_PullRequestComRotuloVersao_EIgnorado', () => {
  const prComRotulo = { ...issueDeVersao, number: 11, pull_request: {} };
  assert.equal(escolherIssueDeVersao([prComRotulo, issueNova], issueNova), null);
});

test('textoDaAlteracaoDeEscopo_IssueNova_CitaNumeroTituloEData', () => {
  const texto = textoDaAlteracaoDeEscopo(issueNova, '2026-12-03T15:20:00Z');
  assert.match(texto, /2026-12-03/);
  assert.match(texto, /#42 — \[BUG\] Sessão expira cedo/);
  assert.match(texto, /seção 6/);
});

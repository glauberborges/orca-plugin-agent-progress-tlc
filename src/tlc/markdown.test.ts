import { assert, test } from 'orca/testing'
import { field, isApproved, isPlaceholder, normalize, section, stripFences, tables } from './markdown'

test('TLC-13 normaliza BOM e CRLF antes de ler linhas', () => {
  assert.deepEqual(normalize('﻿# Título\r\nlinha\r\n'), ['# Título', 'linha', ''])
})

test('TLC-04 ignora conteúdo dentro de cercas de código', () => {
  const lines = normalize('a\n```md\n- [x] **S1** falso\n```\nb')
  assert.deepEqual(stripFences(lines), ['a', 'b'])
})

test('section devolve as linhas até o próximo cabeçalho de mesmo nível ou maior', () => {
  const lines = normalize('# T\n## Slices\n- a\n### sub\n- b\n## Checks\n- c')
  assert.deepEqual(section(lines, 'Slices'), ['- a', '### sub', '- b'])
  assert.deepEqual(section(lines, 'Ausente'), [])
})

test('TLC-13 tabelas aceitam pipe escapado e em código', () => {
  const lines = normalize('| Check | Proof | Result |\n| --- | --- | --- |\n| A-01 | `run x \\| ok` | pass |')
  const [t] = tables(lines)
  assert.deepEqual(t.header, ['check', 'proof', 'result'])
  assert.deepEqual(t.rows[0], ['A-01', '`run x | ok`', 'pass'])
})

test('field lê **Nome**: valor com variações de ênfase', () => {
  const lines = normalize('**HEAD**: abc1234\n**Tree** : clean\n- **Branch**: main')
  assert.equal(field(lines, 'HEAD'), 'abc1234')
  assert.equal(field(lines, 'Tree'), 'clean')
  assert.equal(field(lines, 'Branch'), 'main')
  assert.equal(field(lines, 'Nada'), null)
})

test('aprovação exige data e fala atribuída ao usuário', () => {
  assert.equal(isApproved(normalize('**Approved**: 2026-01-02 - user: "pode seguir"')), true)
  assert.equal(isApproved(normalize('**Approved**: [written when the user approves - YYYY-MM-DD - user: "their words"]')), false)
  assert.equal(isApproved(normalize('**Status**: Approved')), false)
  assert.equal(isApproved(normalize('```\n**Approved**: 2026-01-02 - user: "x y"\n```')), false)
})

test('isPlaceholder reconhece campos de template e vazios', () => {
  assert.equal(isPlaceholder(''), true)
  assert.equal(isPlaceholder('[each answer the user gave]'), true)
  assert.equal(isPlaceholder('none'), false)
  assert.equal(isPlaceholder('Verifier at abc1234 - returned'), false)
})

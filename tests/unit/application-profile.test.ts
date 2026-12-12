import assert from 'node:assert/strict'
import test from 'node:test'
import {
  resolveApplicationBaseUrl,
  resolveApplicationCode,
  resolveApplicationEnvironment,
  isApplicationCode
} from '../../src/config/application'

test('deployment codes are open ended and invalid identities fail closed', () => {
  assert.equal(resolveApplicationCode(undefined), 'platform')
  assert.equal(resolveApplicationCode('NEW-2027'), 'new-2027')
  for (const invalid of [
    '123',
    '../other',
    '__proto__',
    'constructor',
    'prototype',
    'a'.repeat(65)
  ]) {
    assert.equal(isApplicationCode(invalid), false)
    assert.throws(() => resolveApplicationCode(invalid))
  }
})

test('environment endpoints come from registry without a static repository name', () => {
  assert.equal(resolveApplicationEnvironment('production', 'art-si.github.io'), 'pages')
  assert.equal(resolveApplicationEnvironment('development', 'localhost'), 'development')
  assert.equal(resolveApplicationEnvironment('staging'), 'staging')
  assert.equal(
    resolveApplicationBaseUrl('/custom/', 'https://art-si.github.io').href,
    'https://art-si.github.io/custom/'
  )
  assert.equal(
    resolveApplicationBaseUrl('http://localhost:3012/', 'http://localhost:3006', true).href,
    'http://localhost:3012/'
  )
  assert.equal(
    resolveApplicationBaseUrl('https://test.example.com/', 'https://art-si.github.io').href,
    'https://test.example.com/'
  )
  for (const url of [
    '//bad.example',
    'javascript:alert(1)',
    'https://x@y.example.com',
    'http://localhost:1234',
    '/\\bad.example'
  ])
    assert.throws(() => resolveApplicationBaseUrl(url, 'https://platform.example'))
})

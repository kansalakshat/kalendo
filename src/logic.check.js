import assert from 'node:assert/strict'
import { approvedAt, breakdown, buildEvents, dayKey, monthGrid, reviewedAt, toItem } from './logic.js'

const raw = (o) => ({
  html_url: 'https://github.com/a/b/pull/1', title: 't', number: 1,
  repository_url: 'https://api.github.com/repos/a/b', state: 'closed',
  created_at: '2026-11-02T10:00:00Z', closed_at: '2026-11-05T10:00:00Z', ...o,
})

const pr = toItem(raw({ pull_request: { merged_at: '2026-11-05T10:00:00Z' } }))
assert.equal(pr.type, 'pr')
assert.equal(pr.repo, 'a/b')

const closedPr = toItem(raw({ pull_request: { merged_at: null } }))
const issue = toItem(raw({ state: 'open', closed_at: null }))

const ev = buildEvents([pr, closedPr, issue])
const all = Object.values(ev).flat().map((e) => e.kind).sort()
assert.deepEqual(all, ['assigned', 'assigned', 'issue-opened', 'pr-closed', 'pr-merged'])
assert.equal(ev[dayKey('2026-11-05T10:00:00Z')].length, 2)

const g = monthGrid(2026, 10) // Nov 2026 starts on Sunday
assert.equal(g.length, 42)
assert.equal(dayKey(g[0]), '2026-11-01')
assert.equal(dayKey(monthGrid(2026, 11)[0]), '2026-11-29') // Dec 1 is Tuesday

const rv = (login, state, day, type = 'User') => ({ user: { login, type }, state, submitted_at: `2026-11-${day}T00:00:00Z` })
assert.equal(approvedAt([rv('coderabbitai[bot]', 'APPROVED', 10, 'Bot')], 'me'), null) // bot ignored
assert.equal(approvedAt([rv('me', 'APPROVED', 10)], 'me'), null) // self ignored
assert.equal(approvedAt([rv('m', 'APPROVED', 10), rv('m', 'COMMENTED', 20)], 'me'), '2026-11-10T00:00:00Z')
assert.equal(approvedAt([rv('m', 'APPROVED', 10), rv('m', 'CHANGES_REQUESTED', 12)], 'me'), null) // retracted
assert.equal(approvedAt([rv('m', 'APPROVED', 10), rv('m', 'DISMISSED', 12)], 'me'), null)
assert.equal(approvedAt([rv('a', 'APPROVED', 10), rv('b', 'APPROVED', 15)], 'me'), '2026-11-15T00:00:00Z')

const other = { ...issue, id: 'x', repo: 'c/d' }
const byRepo = breakdown([pr, closedPr, issue, other], (i) => i.repo)
assert.deepEqual(byRepo.map((s) => s.name), ['a/b', 'c/d'])
assert.deepEqual(byRepo[0], { name: 'a/b', issues: 1, prs: 2, merged: 1, reviewed: 0, approved: 0, open: 0, untouched: 0, mergeDays: 3 })
const byOrg = breakdown([pr, other, { ...other, repo: 'c/e' }], (i) => i.repo.split('/')[0])
assert.deepEqual(byOrg.map((s) => [s.name, s.issues + s.prs]), [['a', 1], ['c', 2]]) // 100% before no-PR org
const zero = { ...closedPr, id: 'z', repo: 'e/f' } // 0% merge rate still above no-PR repo
assert.deepEqual(breakdown([other, zero, pr], (i) => i.repo).map((s) => s.name), ['a/b', 'e/f', 'c/d'])

const waiting = { ...closedPr, id: 'w', state: 'open', closed: null, approved: true }
assert.equal(breakdown([waiting, { ...pr, approved: true }], (i) => i.repo)[0].approved, 1) // merged doesn't count
assert.equal(breakdown([waiting, issue], (i) => i.repo)[0].open, 1) // open issue not counted
const fresh = { ...waiting, id: 'f', approved: false }
assert.equal(breakdown([waiting, fresh, { ...fresh, id: 'r', reviewed: true }, issue], (i) => i.repo)[0].untouched, 1) // only open PR with no review/approval

assert.equal(reviewedAt([rv('bot[bot]', 'COMMENTED', 10, 'Bot'), rv('me', 'COMMENTED', 11)], 'me'), null) // bots + self ignored
assert.equal(reviewedAt([rv('m', 'CHANGES_REQUESTED', 10), rv('m', 'COMMENTED', 12), rv('x', 'PENDING', 14)], 'me'), '2026-11-12T00:00:00Z')
assert.equal(breakdown([{ ...waiting, approved: false, reviewed: true }], (i) => i.repo)[0].reviewed, 1)

console.log('logic checks passed')

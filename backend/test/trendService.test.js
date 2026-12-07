const test = require('node:test')
const assert = require('node:assert/strict')
const { groupCounts, groupRsvps, calculateVelocity, calculateRsvpVelocity, rankHotCategories } = require('../src/services/trendService')

test('groupCounts ranks event activity deterministically', () => {
  const result = groupCounts([{ category: 'Music' }, { category: 'Sports' }, { category: 'Music' }, { category: 'Food' }], 'category')
  assert.deepEqual(result, [{ name: 'Music', count: 2 }, { name: 'Food', count: 1 }, { name: 'Sports', count: 1 }])
})

test('groupRsvps sums RSVP counts by category', () => {
  const result = groupRsvps([{ category: 'Music', rsvpCount: 8 }, { category: 'Music', rsvpCount: 2 }, { category: 'Sports', rsvpCount: 5 }], 'category')
  assert.deepEqual(result, [{ name: 'Music', rsvps: 10 }, { name: 'Sports', rsvps: 5 }])
})

test('calculateVelocity compares activity rates between two equal periods', () => {
  const result = calculateVelocity([{ createdAt: 100 }, { createdAt: 200 }, { createdAt: 700 }, { createdAt: 800 }, { createdAt: 900 }], 'createdAt', 0, 1000)
  assert.equal(result.firstPeriodCount, 2)
  assert.equal(result.secondPeriodCount, 3)
  assert.equal(result.changePercent, 50)
})

test('calculateRsvpVelocity uses RSVP creation timestamps', () => {
  const result = calculateRsvpVelocity([{ createdAt: 100 }, { createdAt: 200 }, { createdAt: 700 }, { createdAt: 800 }], 0, 1000)
  assert.equal(result.firstPeriodCount, 2)
  assert.equal(result.secondPeriodCount, 2)
  assert.equal(result.changePercent, 0)
})

test('rankHotCategories prioritizes RSVP activity and then event count', () => {
  const result = rankHotCategories(
    [{ name: 'Food', count: 5 }, { name: 'Music', count: 2 }, { name: 'Sports', count: 2 }],
    [{ name: 'Music', rsvps: 20 }, { name: 'Sports', rsvps: 10 }, { name: 'Food', rsvps: 10 }],
  )
  assert.deepEqual(result, [{ name: 'Music', eventCount: 2, rsvps: 20 }, { name: 'Food', eventCount: 5, rsvps: 10 }, { name: 'Sports', eventCount: 2, rsvps: 10 }])
})


test('groupStatusCounts ranks lifecycle states deterministically', () => {
  const { groupStatusCounts } = require('../src/services/trendService')
  assert.deepEqual(
    groupStatusCounts([{ status: 'PUBLISHED' }, { status: 'EXPIRED' }, { status: 'PUBLISHED' }]),
    [{ status: 'PUBLISHED', count: 2 }, { status: 'EXPIRED', count: 1 }],
  )
})

test('calculateRsvpEngagement measures events with at least one RSVP', () => {
  const { calculateRsvpEngagement } = require('../src/services/trendService')
  assert.deepEqual(
    calculateRsvpEngagement([{ rsvpCount: 3 }, { rsvpCount: 0 }, { rsvpCount: 1 }]),
    { eventsWithRsvps: 2, eventCount: 3, engagementRatePercent: 66.67 },
  )
})

test('calculateRequestFulfillment separates active demand from resolved outcomes', () => {
  const { calculateRequestFulfillment } = require('../src/services/trendService')
  assert.deepEqual(
    calculateRequestFulfillment([
      { status: 'CONFIRMED', demandCount: 20 },
      { status: 'DECLINED', demandCount: 4 },
      { status: 'THRESHOLD_REACHED', demandCount: 15 },
      { status: 'COLLECTING_DEMAND', demandCount: 7 },
    ]),
    {
      requestCount: 4,
      resolvedRequestCount: 2,
      confirmedRequestCount: 1,
      thresholdReachedRequests: 1,
      demandTotal: 46,
      confirmationRatePercent: 50,
    },
  )
})

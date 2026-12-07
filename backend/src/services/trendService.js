const eventRepository = require('../repositories/eventRepository')
const eventRequestRepository = require('../repositories/eventRequestRepository')
const rsvpRepository = require('../repositories/rsvpRepository')

const DEFAULT_WINDOW_DAYS = 30
const MAX_WINDOW_DAYS = 90
const MAX_RESULTS = 20

function safePositiveInteger(value, fallback, max) {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed <= 0) return fallback
  return Math.min(parsed, max)
}

function startOfDay(timestamp) {
  const date = new Date(timestamp)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

function daysBetween(start, end) {
  return Math.max(1, Math.ceil((end - start) / 86400000))
}

function groupCounts(items, key) {
  const counts = new Map()
  for (const item of items) {
    const value = String(item[key] || '').trim() || 'Unknown'
    counts.set(value, (counts.get(value) || 0) + 1)
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

function groupRsvps(items, key) {
  const totals = new Map()
  for (const item of items) {
    const value = String(item[key] || '').trim() || 'Unknown'
    totals.set(value, (totals.get(value) || 0) + Math.max(0, Number(item.rsvpCount) || 0))
  }
  return [...totals.entries()]
    .map(([name, rsvps]) => ({ name, rsvps }))
    .sort((a, b) => b.rsvps - a.rsvps || a.name.localeCompare(b.name))
}

function calculateVelocity(items, timestampKey, windowStart, windowEnd) {
  const midpoint = windowStart + Math.floor((windowEnd - windowStart) / 2)
  const first = items.filter((item) => Number(item[timestampKey]) >= windowStart && Number(item[timestampKey]) < midpoint).length
  const second = items.filter((item) => Number(item[timestampKey]) >= midpoint && Number(item[timestampKey]) <= windowEnd).length
  const days = daysBetween(windowStart, midpoint)
  const currentDays = daysBetween(midpoint, windowEnd)
  const firstRate = first / days
  const secondRate = second / currentDays
  const changePercent = firstRate === 0 ? (secondRate > 0 ? 100 : 0) : Math.round(((secondRate - firstRate) / firstRate) * 100)
  return { firstPeriodCount: first, secondPeriodCount: second, firstPeriodRatePerDay: Number(firstRate.toFixed(3)), secondPeriodRatePerDay: Number(secondRate.toFixed(3)), changePercent }
}

function calculateRsvpVelocity(rsvps, windowStart, windowEnd) {
  return calculateVelocity(rsvps, 'createdAt', windowStart, windowEnd)
}

function buildTrendSignals(events, requests, rsvps, now, windowStart, windowEnd) {
  const upcoming = events.filter((event) => Number(event.startTime) > now && Number(event.expireAt) > now)
  const eventMap = new Map(events.map((event) => [event.eventId, event]))
  const enrichedRsvps = rsvps.map((rsvp) => ({ ...rsvp, event: eventMap.get(rsvp.eventId) })).filter((rsvp) => rsvp.event)
  const categoryActivity = groupCounts(events, 'category').slice(0, MAX_RESULTS)
  const locationActivity = groupCounts(events, 'city').slice(0, MAX_RESULTS)
  const categoryRsvps = groupRsvps(events, 'category').slice(0, MAX_RESULTS)
  const locationRsvps = groupRsvps(events, 'city').slice(0, MAX_RESULTS)
  const rsvpCategoryActivity = groupCounts(enrichedRsvps.map((rsvp) => ({ category: rsvp.event.category })), 'category').slice(0, MAX_RESULTS)
  const rsvpLocationActivity = groupCounts(enrichedRsvps.map((rsvp) => ({ city: rsvp.event.city })), 'city').slice(0, MAX_RESULTS)
  const totalRsvps = events.reduce((sum, event) => sum + Math.max(0, Number(event.rsvpCount) || 0), 0)
  const averageRsvps = events.length ? Number((totalRsvps / events.length).toFixed(2)) : 0
  const demandTotal = requests.reduce((sum, request) => sum + Math.max(0, Number(request.demandCount) || 0), 0)
  const thresholdReached = requests.filter((request) => request.status === 'THRESHOLD_REACHED').length
  const eventLifecycle = groupStatusCounts(events)
  const rsvpEngagement = calculateRsvpEngagement(events)
  const requestLifecycle = groupStatusCounts(requests)

  return {
    eventCount: events.length,
    upcomingEventCount: upcoming.length,
    totalRsvps,
    averageRsvpsPerEvent: averageRsvps,
    communityRequestCount: requests.length,
    communityDemandTotal: demandTotal,
    thresholdReachedRequests: thresholdReached,
    eventLifecycle,
    requestLifecycle,
    rsvpEngagement,
    requestFulfillment: calculateRequestFulfillment(requests),
    eventCreationVelocity: calculateVelocity(events, 'createdAt', windowStart, windowEnd),
    rsvpVelocity: calculateRsvpVelocity(rsvps, windowStart, windowEnd),
    categoryActivity,
    locationActivity,
    categoryRsvps,
    locationRsvps,
    rsvpCategoryActivity,
    rsvpLocationActivity,
  }
}

function groupStatusCounts(items, key = 'status') {
  const counts = new Map()
  for (const item of items) {
    const value = String(item[key] || '').trim() || 'UNKNOWN'
    counts.set(value, (counts.get(value) || 0) + 1)
  }
  return [...counts.entries()]
    .map(([status, count]) => ({ status, count }))
    .sort((a, b) => b.count - a.count || a.status.localeCompare(b.status))
}

function calculateRsvpEngagement(events) {
  if (!events.length) return { eventsWithRsvps: 0, eventCount: 0, engagementRatePercent: 0 }
  const eventsWithRsvps = events.filter((event) => Number(event.rsvpCount) > 0).length
  return {
    eventsWithRsvps,
    eventCount: events.length,
    engagementRatePercent: Number(((eventsWithRsvps / events.length) * 100).toFixed(2)),
  }
}

function calculateRequestFulfillment(requests) {
  const resolved = requests.filter((request) => ['CONFIRMED', 'DECLINED'].includes(request.status))
  const confirmed = requests.filter((request) => request.status === 'CONFIRMED').length
  const thresholdReached = requests.filter((request) => request.status === 'THRESHOLD_REACHED').length
  const demandTotal = requests.reduce((sum, request) => sum + Math.max(0, Number(request.demandCount) || 0), 0)
  return {
    requestCount: requests.length,
    resolvedRequestCount: resolved.length,
    confirmedRequestCount: confirmed,
    thresholdReachedRequests: thresholdReached,
    demandTotal,
    confirmationRatePercent: resolved.length ? Number(((confirmed / resolved.length) * 100).toFixed(2)) : 0,
  }
}

function buildCategoryMomentum(events, windowStart, windowEnd) {
  const midpoint = windowStart + Math.floor((windowEnd - windowStart) / 2)
  const categories = [...new Set(events.map((event) => String(event.category || '').trim() || 'Unknown'))]
  return categories.map((name) => {
    const categoryEvents = events.filter((event) => (String(event.category || '').trim() || 'Unknown') === name)
    return { name, ...calculateVelocity(categoryEvents, 'createdAt', windowStart, windowEnd) }
  }).sort((a, b) => b.changePercent - a.changePercent || b.secondPeriodCount - a.secondPeriodCount || a.name.localeCompare(b.name))
}

function rankHotCategories(categoryActivity, categoryRsvps) {
  const rsvpMap = new Map(categoryRsvps.map((item) => [item.name, item.rsvps]))
  return categoryActivity.map((item) => ({ name: item.name, eventCount: item.count, rsvps: rsvpMap.get(item.name) || 0 }))
    .sort((a, b) => b.rsvps - a.rsvps || b.eventCount - a.eventCount || a.name.localeCompare(b.name)).slice(0, MAX_RESULTS)
}

async function analyzeTrends({ days = DEFAULT_WINDOW_DAYS, category, city } = {}) {
  const safeDays = safePositiveInteger(days, DEFAULT_WINDOW_DAYS, MAX_WINDOW_DAYS)
  const now = Date.now()
  const windowEnd = now
  const windowStart = startOfDay(now - safeDays * 86400000)

  const allEvents = await eventRepository.getEvents()
  let events = allEvents.filter((event) => Number(event.createdAt) >= windowStart && Number(event.createdAt) <= windowEnd)
  if (category) events = events.filter((event) => String(event.category).toLowerCase() === String(category).trim().toLowerCase())
  if (city) events = events.filter((event) => String(event.city).toLowerCase() === String(city).trim().toLowerCase())

  const allRequests = typeof eventRequestRepository.getAllEventRequests === 'function'
    ? await eventRequestRepository.getAllEventRequests()
    : await eventRequestRepository.getEventRequests()
  let requests = allRequests.filter((request) => Number(request.createdAt) >= windowStart && Number(request.createdAt) <= windowEnd)
  if (category) requests = requests.filter((request) => String(request.category).toLowerCase() === String(category).trim().toLowerCase())
  if (city) requests = requests.filter((request) => String(request.city).toLowerCase() === String(city).trim().toLowerCase())

  let rsvps = await rsvpRepository.getRecentRSVPs(windowStart, windowEnd)
  if (category || city) {
    const eventIds = new Set(allEvents
      .filter((event) => (!category || String(event.category).toLowerCase() === String(category).trim().toLowerCase()) && (!city || String(event.city).toLowerCase() === String(city).trim().toLowerCase()))
      .map((event) => event.eventId))
    rsvps = rsvps.filter((rsvp) => eventIds.has(rsvp.eventId))
  }

  const signals = buildTrendSignals(events, requests, rsvps, now, windowStart, windowEnd)
  const categoryMomentum = buildCategoryMomentum(events, windowStart, windowEnd)
  const demandCategories = groupRsvps(requests.map((request) => ({ category: request.category, rsvpCount: request.demandCount })), 'category')
  const demandLocations = groupRsvps(requests.map((request) => ({ city: request.city, rsvpCount: request.demandCount })), 'city')

  return {
    version: 'phase2-deterministic-trends-v2',
    generatedAt: now,
    window: { days: safeDays, startTime: windowStart, endTime: windowEnd },
    filters: { category: category || null, city: city || null },
    signals,
    insights: {
      hotCategories: rankHotCategories(signals.categoryActivity, signals.categoryRsvps),
      highDemandCategories: demandCategories.slice(0, MAX_RESULTS),
      highDemandCities: demandLocations.slice(0, MAX_RESULTS),
      eventSupplyVsDemand: {
        eventCount: signals.eventCount,
        communityRequestCount: signals.communityRequestCount,
        communityDemandTotal: signals.communityDemandTotal,
        thresholdReachedRequests: signals.thresholdReachedRequests,
        confirmedRequests: signals.requestFulfillment.confirmedRequestCount,
        confirmationRatePercent: signals.requestFulfillment.confirmationRatePercent,
      },
      lifecycle: {
        eventStatusCounts: signals.eventLifecycle,
        requestStatusCounts: signals.requestLifecycle,
      },
      rsvpEngagement: signals.rsvpEngagement,
      categoryMomentum: categoryMomentum.slice(0, MAX_RESULTS),
    },
  }
}

module.exports = { DEFAULT_WINDOW_DAYS, MAX_WINDOW_DAYS, MAX_RESULTS, safePositiveInteger, groupCounts, groupRsvps, groupStatusCounts, calculateVelocity, calculateRsvpVelocity, calculateRsvpEngagement, calculateRequestFulfillment, buildCategoryMomentum, rankHotCategories, analyzeTrends }

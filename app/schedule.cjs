'use strict';

const {link}=require('./problem-links.cjs');
const steps = [1, 3, 7, 14, 30, 60];
const ratings = ['Again', 'Hard', 'Got it'];
const fields = ['title', 'source', 'difficulty', 'patterns', 'insight', 'mistake', 'url', 'prompt', 'approach', 'complexity', 'recognition'];

function localDay(d = new Date()) {
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}
function isDay(day) {
  return typeof day === 'string' && /^(19|20|21)\d\d-\d\d-\d\d$/.test(day) &&
    Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0,10) === day;
}
// Store civil dates. UTC arithmetic avoids 23/25-hour daylight-saving days.
function add(day, n) {
  return new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
}
function advance(interval, rating) {
  if (!steps.includes(interval) || !ratings.includes(rating)) throw Error('Invalid interval or rating.');
  if (rating === 'Again') return 1;
  return rating === 'Hard' ? interval : steps[Math.min(steps.indexOf(interval)+1, steps.length-1)];
}
function clean(value, limit = 32000) {
  if (value == null) return '';
  if (typeof value !== 'string' || value.length > limit || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value))
    throw Error('Enter plain text of at most '+limit+' characters.');
  return value.trim();
}
function details(data) {
  const result = {};
  for (const key of fields) result[key] = clean(data[key], ['title','source','difficulty'].includes(key) ? 300 : 32000);
  if (!result.title || !result.source) throw Error('Title and source are required.');
  if (!/[^\s\p{Cf}]/u.test(result.insight)) throw Error('Write a key insight before saving the problem.');
  link(result.url);
  return result;
}
function sameProblem(a,b) {
  return (a.url && b.url && link(a.url) === link(b.url)) ||
    (a.title.toLowerCase() === b.title.toLowerCase() && a.source.toLowerCase() === b.source.toLowerCase());
}
function dayState(a, today) {
  if (!a) return 'untracked';
  if(a.skipped)return 'skipped';
  const count = a.fresh + a.carry - (a.moved||0);
  return !count ? 'rest' : a.completed === count ? 'consistent' : a.day === today ? 'open' : 'missed';
}
module.exports = {steps,ratings,localDay,isDay,add,advance,link,details,clean,sameProblem,dayState};

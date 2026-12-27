'use strict';
const { roleSettings } = require('./decision-models');
const actionWords = /\b(?:analy[sz]e|attach|book|build|calculate|cancel|classify|click|close|compare|copy|create|delete|download|draft|edit|enter|export|extract|fill|filter|format|find|import|join|launch|move|navigate|open|organize|paste|plan|prepare|press|print|read|reconcile|rename|replace|research|review|save|schedule|scroll|search|select|send|sort|submit|summari[sz]e|switch|transcribe|type|update|upload|verify|wait|write)\b/gi;
const appWords = /\b(?:chrome|edge|excel|explorer|gmail|google drive|google sheets|notepad|onedrive|outlook|powerpoint|slack|teams|word|zoom)\b/gi;
function actionCount(prompt) {
  return (String(prompt || '').match(actionWords) || []).length;
}
function distinctTargets(prompt) {
  return new Set((String(prompt || '').toLowerCase().match(appWords) || []).map(value => value.replace(/\s+/g, ' '))).size;
}
function isComplexTask(prompt, payload = {}) {
  return payload.recovery === true || (Array.isArray(payload.observations) &&
    payload.observations.some(x => /failed|unverified|independent check/i.test(String(x)))) ||
    payload.verifyCompletion === true || (Array.isArray(payload.ledger) && payload.ledger.length >= 2) ||
    (() => {
      const text = String(prompt || '');
      const actions = actionCount(text);
      const targets = distinctTargets(text);
      const sentences = text.split(/[.!?;\n]+/).filter(part => part.trim()).length;
      const requestedWords = Number(text.match(/\b(\d{3,5})\s+words?\b/i)?.[1] || 0);
      // Several operations or application targets need the stronger planner even
      // when the user phrases them as a list instead of using "then".
      return actions >= 3 || (targets >= 2 && actions >= 2) || (actions >= 2 && sentences >= 3) || requestedWords > 500 ||
        /\b(?:compare|reconcile|research|multi.step|then|after that|across)\b/i.test(text);
    })();
}
// The quick model only settles one-step requests. Asking it about anything longer just delays the plan.
function isSingleRequest(prompt) {
  const text = String(prompt || '');
  return actionCount(text) <= 1 && !/\b(?:and|then|also)\b|[;\n]/i.test(text);
}
// Listing several plain steps, such as "open, write, save", needs no long thinking. Comparing, research, long
// texts and anything that went wrong do.
function needsThought(prompt, payload = {}) {
  const text = String(prompt || '');
  return payload.recovery === true || payload.verifyCompletion === true ||
    Array.isArray(payload.observations) && payload.observations.some(x => /failed|unverified|independent check/i.test(String(x))) ||
    text.length > 400 || actionCount(text) >= 6 || Number(text.match(/\b(\d{3,5})\s+words?\b/i)?.[1] || 0) > 500 || /\b(?:compare|reconcile|research|multi.step|across|analy[sz]e)\b/i.test(text);
}
function planningSettings(settings, prompt, payload = {}) {
  return isComplexTask(prompt, payload) ? roleSettings(settings, 'deep') : settings;
}
module.exports = { planningSettings, isComplexTask, isSingleRequest, needsThought, actionCount, distinctTargets };

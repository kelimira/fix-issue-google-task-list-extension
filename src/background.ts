import { runAuthFlow, type AuthMsg, type AuthReply } from './auth';

function isAuthMsg(m: unknown): m is AuthMsg {
  return typeof m === 'object' && m !== null && (m as AuthMsg).type === 'AUTH' && typeof (m as AuthMsg).interactive === 'boolean';
}

export function onMessage(msg: unknown, sender: chrome.runtime.MessageSender, sendResponse: (r: unknown) => void): boolean {
  if (sender.id !== chrome.runtime.id || !isAuthMsg(msg)) return false;
  runAuthFlow(msg.interactive)
    .catch((): AuthReply => ({ ok: false, code: 'invalid', message: 'Sign-in failed' }))
    .then((reply) => {
    try {
      sendResponse(reply);
    } catch {
      // Popup closed during consent; the token is already persisted.
    }
  });
  return true;
}

chrome.runtime.onMessage.addListener(onMessage);

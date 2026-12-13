const header = document.querySelector('header');
const nav = document.querySelector('#nav');
const menu = document.querySelector('#menu');
const links = [...nav.querySelectorAll('a')];
const sections = links.map(link => document.querySelector(link.hash));
const floatingChat = document.querySelector('#chatButton');
const introActions = document.querySelector('.actions');

document.querySelector('#year').textContent = new Date().getFullYear();

function setMenu(open) {
  menu.setAttribute('aria-expanded', open);
  nav.classList.toggle('open', open);
  if (open) links[0].focus({preventScroll: true});
}

menu.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
document.addEventListener('click', event => {
  if (!menu.contains(event.target)) setMenu(false);
});
document.addEventListener('focusin', event => {
  if (!header.contains(event.target)) setMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && nav.classList.contains('open')) {
    setMenu(false);
    menu.focus();
  }
});

function updateHeader() {
  const bottom = header.offsetHeight;
  header.classList.toggle('scrolled', window.scrollY > 5);
  floatingChat.hidden = introActions.getBoundingClientRect().bottom > bottom;
  sections.forEach((section, i) => {
    const {top, height} = section.getBoundingClientRect();
    const active = top <= bottom + 48 && top + height > bottom + 48;
    if (active) links[i].setAttribute('aria-current', 'location');
    else links[i].removeAttribute('aria-current');
  });
}
window.addEventListener('scroll', updateHeader, {passive: true});
window.addEventListener('resize', updateHeader);
updateHeader();

const reveal = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    entry.target.classList.add('reveal');
    reveal.unobserve(entry.target);
  }
});
document.querySelectorAll('#about > div, article, .skills > div, .education, footer .block > div')
  .forEach(element => reveal.observe(element));

// Vanya
const CHAT_API_URL = 'https://rohit-portfolio-chat.yashie160.workers.dev';
const chat = document.querySelector('#chatWindow');
const chatInput = document.querySelector('#chatInput');
const chatSend = document.querySelector('#chatSend');
const messages = document.querySelector('#chatMessages');
const suggestions = document.querySelector('#suggestions');
const historyTurns = [];

function setAvatar() {
  const now = new Date();
  const index = (now.getUTCDate() + Math.floor(now.getUTCHours() / 4)) % 7;
  document.querySelector('#avatar').src = 'vanya_avatar' + (index ? index + 1 : '') + '.png';
}

document.querySelectorAll('[data-chat]').forEach(button => {
  button.addEventListener('click', () => {
    setAvatar();
    chat.showModal();
    chatInput.focus();
    messages.scrollTop = messages.scrollHeight;
  });
});
document.querySelector('#chatClose').addEventListener('click', () => chat.close());
chat.addEventListener('click', event => {
  if (event.target !== chat) return;
  const rect = chat.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom) chat.close();
});
suggestions.addEventListener('click', event => {
  if (!event.target.matches('button')) return;
  chatInput.value = event.target.textContent;
  chatInput.form.requestSubmit();
});

function bubble(text, className) {
  const node = document.createElement('p');
  node.className = className;
  node.textContent = text;
  messages.append(node);
  messages.scrollTop = messages.scrollHeight;
  return node;
}

// Linkify URLs without interpreting chat text as HTML.
function renderReply(node, text) {
  const parts = text.split(/(https?:\/\/[^\s<>"]+[^\s<>".,!?;)\]])/g);
  node.replaceChildren(...parts.map((part, index) => {
    if (index % 2 === 0) return part;
    const link = document.createElement('a');
    link.href = part;
    link.textContent = part;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  }));
}

async function streamReply(node) {
  const response = await fetch(CHAT_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: historyTurns }),
    signal: AbortSignal.timeout(90000)
  });
  if (!response.ok || !response.body) throw new Error('Chat unavailable');

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  let reply = '';
  // A network chunk can split an SSE line, including in the middle of a token.
  while (true) {
    const {value, done} = await reader.read();
    const lines = (pending + (value ?? '')).split('\n');
    pending = done ? '' : lines.pop();
    let complete = done;
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') {
        complete = true;
        break;
      }
      if (data) reply += JSON.parse(data).choices?.[0]?.delta?.content ?? '';
    }
    if (reply) {
      const atEnd = messages.scrollHeight - messages.clientHeight - messages.scrollTop < 30;
      node.textContent = reply;
      if (atEnd) messages.scrollTop = messages.scrollHeight;
    }
    if (complete) break;
  }
  if (!reply.trim()) throw new Error('Empty response');
  renderReply(node, reply);
  return reply;
}

function logConversation(userMessage, reply) {
  // Retain the existing proxy and Google Sheets field names.
  const answer = reply.length > 5000 ? reply.slice(0, 5000) + '…' : reply;
  const payload = {
    timestamp: new Date().toISOString(),
    page: window.location.href,
    turn: historyTurns.length / 2,
    userMessage, user: userMessage,
    botResponse: answer, vanyaReply: answer, response: answer,
    botMessage: answer, assistantMessage: answer, message: answer
  };
  fetch(CHAT_API_URL + '/log', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  }).catch(() => console.warn('Chat log unavailable'));
}

chatInput.form.addEventListener('submit', async event => {
  event.preventDefault();
  const message = chatInput.value.trim();
  if (!message || chatSend.disabled) return;
  suggestions.hidden = true;
  chatInput.value = '';
  chatSend.disabled = true;
  historyTurns.push({role: 'user', content: message});
  bubble(message, 'user');
  const node = bubble('Thinking…', 'assistant');
  try {
    const reply = await streamReply(node);
    historyTurns.push({role: 'assistant', content: reply});
    logConversation(message, reply);
  } catch {
    historyTurns.pop();
    const email = document.createElement('a');
    email.href = 'mailto:rohitsaroj29@gmail.com';
    email.textContent = 'email Rohit';
    node.replaceChildren('I couldn’t connect. Please try again or ', email, '.');
    if (!chatInput.value) chatInput.value = message;
    messages.scrollTop = messages.scrollHeight;
  } finally {
    chatSend.disabled = false;
    if (chat.open && !matchMedia('(pointer: coarse)').matches) chatInput.focus();
  }
});

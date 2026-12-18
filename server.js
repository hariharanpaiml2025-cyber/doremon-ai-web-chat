// Doremon AI — phone-friendly version: chat page + backend in ONE file.
// Upload only server.js and package.json to GitHub. No folders needed.
// Set GEMINI_API_KEY in Render Environment settings. Never put the key in this file.
import { createServer } from "node:http";

const PORT = process.env.PORT || 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "";
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const DEMO_MODE = process.env.DEMO_MODE === "true";
const MAX_TOKENS = Number(process.env.MAX_TOKENS || 600);
const hits = new Map();
const PAGE = "<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>Doremon AI \u2014 Chat</title>\n<style>\n  :root{--blue:#1e88e5;--bg:#f4f8fc;--ink:#16324a}\n  *{box-sizing:border-box} body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--ink);display:flex;flex-direction:column;height:100dvh}\n  header{background:var(--blue);color:#fff;padding:14px 18px;font-weight:700;font-size:20px}\n  header small{display:block;font-weight:400;font-size:13px;opacity:.9}\n  #chat{flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:10px;max-width:820px;width:100%;margin:0 auto}\n  .msg{padding:10px 14px;border-radius:16px;max-width:85%;white-space:pre-wrap;line-height:1.45}\n  .user{align-self:flex-end;background:var(--blue);color:#fff;border-bottom-right-radius:4px}\n  .assistant{align-self:flex-start;background:#fff;border:1px solid #dbe7f2;border-bottom-left-radius:4px}\n  .error{background:#fdecec;border-color:#f5c2c2}\n  form{display:flex;gap:8px;padding:12px;max-width:820px;width:100%;margin:0 auto}\n  input{flex:1;padding:12px 14px;border:1px solid #c9d9e8;border-radius:999px;font-size:16px}\n  button{background:var(--blue);color:#fff;border:0;border-radius:999px;padding:12px 20px;font-size:16px;cursor:pointer}\n  button:disabled{opacity:.55}\n</style>\n</head>\n<body>\n<header>\ud83e\udd16 Doremon AI<small>Ask me anything \u2014 learning, coding, writing, ideas</small></header>\n<main id=\"chat\"><div class=\"msg assistant\">Hi! I'm Doremon AI. Type your question below and press Send.</div></main>\n<form id=\"form\">\n  <input id=\"input\" placeholder=\"Type your question\u2026\" autocomplete=\"off\" maxlength=\"4000\" required>\n  <button id=\"send\" type=\"submit\">Send</button>\n</form>\n<script>\nconst chat = document.getElementById('chat');\nconst form = document.getElementById('form');\nconst input = document.getElementById('input');\nconst send = document.getElementById('send');\nconst history = []; // {role, content} \u2014 sent to the server so follow-ups remember context\n\nfunction add(text, cls) {\n  const div = document.createElement('div');\n  div.className = 'msg ' + cls;\n  div.textContent = text; // textContent, never innerHTML: visitor text can't inject HTML\n  chat.appendChild(div);\n  chat.scrollTop = chat.scrollHeight;\n  return div;\n}\n\nform.addEventListener('submit', async (e) => {\n  e.preventDefault();\n  const text = input.value.trim();\n  if (!text) return;\n  input.value = '';\n  add(text, 'user');\n  history.push({ role: 'user', content: text });\n  const thinking = add('Thinking\u2026', 'assistant');\n  send.disabled = true;\n  try {\n    const res = await fetch('/chat', {\n      method: 'POST',\n      headers: { 'Content-Type': 'application/json' },\n      body: JSON.stringify({ messages: history.slice(-30) }),\n    });\n    const data = await res.json().catch(() => ({}));\n    if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');\n    thinking.textContent = data.reply;\n    history.push({ role: 'assistant', content: data.reply });\n  } catch (err) {\n    thinking.textContent = err.message;\n    thinking.classList.add('error');\n    history.pop(); // let the visitor retry the same question\n  } finally {\n    send.disabled = false;\n    input.focus();\n    chat.scrollTop = chat.scrollHeight;\n  }\n});\n</script>\n</body>\n</html>\n";

function send(res, status, body, type="application/json") {
  res.writeHead(status, {"Content-Type": type, "X-Content-Type-Options":"nosniff"});
  res.end(type==="application/json" ? JSON.stringify(body) : body);
}
function rateLimited(ip) {
  const now=Date.now(), recent=(hits.get(ip)||[]).filter(t=>now-t<60000);
  if (recent.length>=10) return true;
  recent.push(now); hits.set(ip,recent); return false;
}
const server=createServer(async (req,res)=>{
  const url=new URL(req.url, "http://localhost");
  if (req.method==="GET" && url.pathname==="/") return send(res,200,PAGE,"text/html; charset=utf-8");
  if (req.method==="GET" && url.pathname==="/health") return send(res,200,{ok:true,demo:DEMO_MODE,configured:Boolean(GEMINI_API_KEY)});
  if (req.method!=="POST" || url.pathname!=="/chat") return send(res,404,{error:"Not found"});
  if (rateLimited(req.socket.remoteAddress||"unknown")) return send(res,429,{error:"Too many messages. Please wait a minute."});
  let raw=""; for await (const chunk of req) { raw+=chunk; if(raw.length>100000) return send(res,413,{error:"Message too large."}); }
  let messages; try { messages=JSON.parse(raw).messages; } catch { return send(res,400,{error:"Bad request."}); }
  if (!Array.isArray(messages)||!messages.length||messages.length>30||messages.some(m=>!m||!["user","assistant"].includes(m.role)||typeof m.content!=="string"||!m.content.trim()||m.content.length>4000))
    return send(res,400,{error:"Each message needs a role of user or assistant and text."});
  if (DEMO_MODE) return send(res,200,{reply:`(Demo mode — no AI connected yet) You asked: "${messages.at(-1).content}". Add your API key on the server to get real answers.`});
  if (!GEMINI_API_KEY) return send(res,503,{error:"The AI is not connected yet. The owner needs to add the API key on the server."});
  try {
    const upstream=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`,{
      method:"POST", headers:{"Content-Type":"application/json","x-goog-api-key":GEMINI_API_KEY},
      body:JSON.stringify({systemInstruction:{parts:[{text:"You are Doremon AI, a friendly AI helper. Answer clearly and helpfully."}]},
        contents:messages.map(m=>({role:m.role==="assistant"?"model":"user",parts:[{text:m.content}]})),
        generationConfig:{maxOutputTokens:MAX_TOKENS}})
    });
    if(!upstream.ok) return send(res,502,{error:"The AI service is unavailable right now."});
    const data=await upstream.json();
    const reply=(data?.candidates?.[0]?.content?.parts||[]).map(p=>p?.text||"").join("").trim();
    return reply ? send(res,200,{reply}) : send(res,502,{error:"The AI service returned an empty reply."});
  } catch { return send(res,500,{error:"Something went wrong. Please try again."}); }
});
server.listen(PORT,()=>console.log(`Doremon AI listening on ${PORT}`));

"use strict";
const http=require("node:http"),crypto=require("node:crypto");
const {WebSocketServer,WebSocket}=require("ws");
const PORT=Number(process.env.PORT||3000), PHONE_TOKEN=process.env.PHONE_TOKEN, PROXY_TOKEN=process.env.PROXY_TOKEN;
if(!PHONE_TOKEN||!PROXY_TOKEN){console.error("Set PHONE_TOKEN and PROXY_TOKEN");process.exit(1);}
let phone=null; const streams=new Map();
function equal(a,b){if(typeof a!=="string"||typeof b!=="string")return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&crypto.timingSafeEqual(x,y);}
function auth(req,token){const m=/^Bearer\\s+(.+)$/i.exec(req.headers.authorization||req.headers["proxy-authorization"]||"");return !!m&&equal(m[1],token);}
function send(m){if(!phone||phone.readyState!==WebSocket.OPEN)return false;phone.send(JSON.stringify(m));return true;}
const server=http.createServer((req,res)=>{if(req.url==="/health"){res.writeHead(200,{"content-type":"application/json"});return res.end(JSON.stringify({ok:true,phoneConnected:!!phone&&phone.readyState===WebSocket.OPEN}));}res.writeHead(404);res.end("Not found");});
server.on("connect",(req,client,head)=>{
 if(!auth(req,PROXY_TOKEN)){client.end("HTTP/1.1 407 Proxy Authentication Required\\r\\nProxy-Authenticate: Bearer\\r\\nConnection: close\\r\\n\\r\\n");return;}
 if(!phone||phone.readyState!==WebSocket.OPEN){client.end("HTTP/1.1 503 Phone Agent Offline\\r\\nConnection: close\\r\\n\\r\\n");return;}
 const m=/^\\[([0-9a-fA-F:]+)\\]:(\\d+)$/.exec(req.url)||/^([^:]+):(\\d+)$/.exec(req.url);
 if(!m){client.end("HTTP/1.1 400 Bad Request\\r\\n\\r\\n");return;}
 const id=crypto.randomUUID(),entry={client,opened:false,pendingHead:head};streams.set(id,entry);
 client.on("data",buf=>{if(entry.opened)send({type:"DATA",id,data:buf.toString("base64")});});
 client.on("close",()=>{streams.delete(id);send({type:"CLOSE",id});});
 client.on("error",()=>{streams.delete(id);send({type:"CLOSE",id});});
 if(!send({type:"OPEN",id,host:m[1],port:Number(m[2])})){streams.delete(id);client.destroy();}
});
const wss=new WebSocketServer({noServer:true,maxPayload:1024*1024});
server.on("upgrade",(req,socket,head)=>{if(req.url!=="/agent"||!auth(req,PHONE_TOKEN)){socket.end("HTTP/1.1 401 Unauthorized\\r\\n\\r\\n");return;}wss.handleUpgrade(req,socket,head,ws=>wss.emit("connection",ws,req));});
wss.on("connection",ws=>{
 if(phone&&phone.readyState===WebSocket.OPEN)phone.close(4001,"Replaced");
 phone=ws;console.log("Phone agent connected");
 ws.on("message",raw=>{let m;try{m=JSON.parse(raw.toString());}catch{return;}const e=streams.get(m.id);if(!e)return;
 if(m.type==="OPEN_OK"){e.opened=true;e.client.write("HTTP/1.1 200 Connection Established\\r\\n\\r\\n");if(e.pendingHead?.length)e.client.write(e.pendingHead);}
 else if(m.type==="OPEN_ERROR"){e.client.end("HTTP/1.1 502 Bad Gateway\\r\\n\\r\\n");streams.delete(m.id);}
 else if(m.type==="DATA"&&typeof m.data==="string")e.client.write(Buffer.from(m.data,"base64"));
 else if(m.type==="CLOSE"){e.client.end();streams.delete(m.id);}
 });
 ws.on("close",()=>{if(phone===ws)phone=null;for(const [id,e] of streams){e.client.destroy();streams.delete(id);}console.log("Phone agent disconnected");});
 ws.on("error",e=>console.error("WebSocket:",e.message));
});
server.listen(PORT,"0.0.0.0",()=>console.log("Gateway listening on "+PORT));

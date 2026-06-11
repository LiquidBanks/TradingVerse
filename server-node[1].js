/* TradingVerse Realtime — plain Node server.
   Usage:  npm install ws   then   node server-node.js  [port]
   Serves the game at  http://<host>:<port>/   and websockets at  ws://<host>:<port>/ws
   Drop tradingverse.html next to this file to have the server host the game too. */
const http=require('http');
const fs=require('fs');
const path=require('path');
const {WebSocketServer}=require('ws');
const {Room}=require('./room-core.js');

const PORT=+(process.argv[2]||process.env.PORT||8787);
const conns=new Map(); /* id -> ws */
let nextId=1;

const room=new Room(
  (id,str)=>{const ws=conns.get(id);if(ws&&ws.readyState===1)ws.send(str);},
  (str)=>{for(const ws of conns.values())if(ws.readyState===1)ws.send(str);}
);
room.start();

const server=http.createServer((req,res)=>{
  if(req.url==='/health'){res.writeHead(200);res.end('ok');return;}
  const file=path.join(__dirname,'tradingverse.html');
  if(fs.existsSync(file)){
    res.writeHead(200,{'Content-Type':'text/html'});
    fs.createReadStream(file).pipe(res);
  }else{
    res.writeHead(200,{'Content-Type':'text/plain'});
    res.end('TradingVerse server is up. Open tradingverse.html and connect to ws://'+req.headers.host+'/ws');
  }
});
const wss=new WebSocketServer({server,path:'/ws'});
wss.on('connection',ws=>{
  const id='c'+(nextId++);
  conns.set(id,ws);
  room.onJoin(id);
  ws.on('message',d=>room.onMessage(id,d.toString()));
  ws.on('close',()=>{conns.delete(id);room.onLeave(id);});
  ws.on('error',()=>{});
});
server.listen(PORT,()=>console.log('TradingVerse world is live on port '+PORT+'  (game: http://localhost:'+PORT+'  ·  ws: /ws)'));

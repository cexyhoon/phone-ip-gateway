#!/usr/bin/env python3
import asyncio,base64,ipaddress,json,os,socket,aiohttp
URL=os.environ.get("GATEWAY_URL","").rstrip("/")
TOKEN=os.environ.get("PHONE_TOKEN","")
def public(ip): return ipaddress.ip_address(ip).is_global
async def connect_public(host,port):
 infos=await asyncio.get_running_loop().getaddrinfo(host,port,type=socket.SOCK_STREAM)
 last=None
 for family,kind,proto,_,addr in infos:
  if not public(addr[0]): continue
  sock=socket.socket(family,kind,proto);sock.setblocking(False)
  try:
   await asyncio.get_running_loop().sock_connect(sock,addr)
   return await asyncio.open_connection(sock=sock)
  except Exception as e: last=e;sock.close()
 raise last or OSError("No public destination address")
async def session():
 timeout=aiohttp.ClientTimeout(total=None,sock_connect=30,sock_read=None)
 async with aiohttp.ClientSession(timeout=timeout) as s:
  async with s.ws_connect(URL+"/agent",headers={"Authorization":"Bearer "+TOKEN},heartbeat=20,max_msg_size=1024*1024) as ws:
   print("Phone connected to gateway")
   writers={}; readers={}
   async def pump(i,r):
    try:
     while True:
      b=await r.read(16384)
      if not b: break
      await ws.send_json({"type":"DATA","id":i,"data":base64.b64encode(b).decode()})
    except (Exception,asyncio.CancelledError): pass
    finally:
     await ws.send_json({"type":"CLOSE","id":i})
   async for msg in ws:
    if msg.type==aiohttp.WSMsgType.TEXT:
     try: m=json.loads(msg.data)
     except ValueError: continue
     i=m.get("id");typ=m.get("type")
     if typ=="OPEN":
      try:
       r,w=await connect_public(m["host"],int(m["port"]));writers[i]=w
       readers[i]=asyncio.create_task(pump(i,r))
       await ws.send_json({"type":"OPEN_OK","id":i})
      except Exception as e:
       print("Destination connection refused:",e);await ws.send_json({"type":"OPEN_ERROR","id":i})
     elif typ=="DATA" and i in writers:
      try: writers[i].write(base64.b64decode(m["data"]));await writers[i].drain()
      except Exception: writers[i].close()
     elif typ=="CLOSE":
      w=writers.pop(i,None)
      if w:w.close()
      t=readers.pop(i,None)
      if t:t.cancel()
async def main():
 if not URL.startswith("wss://"): raise SystemExit("GATEWAY_URL must use wss://")
 if not TOKEN: raise SystemExit("Set PHONE_TOKEN")
 while True:
  try: await session()
  except asyncio.CancelledError: raise
  except Exception as e: print("Disconnected:",e,"; retrying in 5s")
  await asyncio.sleep(5)
if __name__=="__main__": asyncio.run(main())

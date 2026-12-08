import { DurableObject } from 'cloudflare:workers';

// The private counter has one coordination object per environment.
// Random visit tokens expire; no IP address, account or browser fingerprint is stored.
export class RadioVisitCounter extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql=ctx.storage.sql;
    ctx.blockConcurrencyWhile(async()=>{
      this.sql.exec('CREATE TABLE IF NOT EXISTS counter (id INTEGER PRIMARY KEY CHECK(id=1), total INTEGER NOT NULL, cleanup INTEGER NOT NULL)');
      this.sql.exec('INSERT OR IGNORE INTO counter(id,total,cleanup) VALUES (1,0,0)');
      this.sql.exec('CREATE TABLE IF NOT EXISTS visits (token TEXT PRIMARY KEY, created_at INTEGER NOT NULL)');
      this.sql.exec('CREATE INDEX IF NOT EXISTS visits_created ON visits(created_at)');
    });
  }
  getTotal() { return this.sql.exec('SELECT total FROM counter WHERE id=1').one().total; }
  recordVisit(token) {
    if(typeof token!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(token))throw new Error('Invalid visit token');
    const now=Date.now();
    return this.ctx.storage.transactionSync(()=>{
      const previous=this.sql.exec('SELECT total,cleanup FROM counter WHERE id=1').one();
      if(now-previous.cleanup>=86400000){
        this.sql.exec('DELETE FROM visits WHERE created_at < ?',now-172800000);
        this.sql.exec('UPDATE counter SET cleanup=? WHERE id=1',now);
      }
      const inserted=this.sql.exec('INSERT OR IGNORE INTO visits(token,created_at) VALUES (?,?) RETURNING token',token,now).toArray().length===1;
      if(inserted)this.sql.exec('UPDATE counter SET total=total+1 WHERE id=1');
      return {total:previous.total+(inserted?1:0),counted:inserted};
    });
  }
}
export default {fetch(){return new Response('Not found',{status:404});}};

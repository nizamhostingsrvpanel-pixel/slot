require("dotenv").config();
const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const cookieParser = require("cookie-parser");
const bcrypt = require("bcryptjs");
const mysql = require("mysql2/promise");
const nodemailer = require("nodemailer");
const crypto = require("crypto");
const path = require("path");
const { Telegraf } = require("telegraf");

const app = express();
app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "20kb" }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "../public")));

const pool = mysql.createPool({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME, waitForConnections: true,
  connectionLimit: 10, timezone: "Z"
});
const sessions = new Map();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 25, standardHeaders: true, legacyHeaders: false });
const mailer = nodemailer.createTransport({
  host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587),
  secure: String(process.env.SMTP_SECURE) === "true",
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
});
const owners = (process.env.TELEGRAM_OWNER_IDS || "").split(",").map(x => x.trim()).filter(Boolean);
const bot = process.env.TELEGRAM_BOT_TOKEN ? new Telegraf(process.env.TELEGRAM_BOT_TOKEN) : null;

const TIERS = [
  {tier:1,name:"Biasa I",chance:21.00,item:"Lencana Kertas"},
  {tier:2,name:"Biasa II",chance:16.00,item:"Stiker Mini"},
  {tier:3,name:"Biasa III",chance:13.00,item:"Kartu Langit"},
  {tier:4,name:"Biasa IV",chance:10.00,item:"Koin Pixel"},
  {tier:5,name:"Tidak Biasa I",chance:8.00,item:"Bingkai Neon"},
  {tier:6,name:"Tidak Biasa II",chance:7.00,item:"Lencana Perak"},
  {tier:7,name:"Tidak Biasa III",chance:6.00,item:"Kartu Aurora"},
  {tier:8,name:"Tidak Biasa IV",chance:5.00,item:"Efek Bintang"},
  {tier:9,name:"Langka I",chance:4.00,item:"Bingkai Kristal"},
  {tier:10,name:"Langka II",chance:3.00,item:"Sayap Pixel"},
  {tier:11,name:"Langka III",chance:2.50,item:"Kartu Meteor"},
  {tier:12,name:"Langka IV",chance:1.80,item:"Efek Galaksi"},
  {tier:13,name:"Epik I",chance:1.20,item:"Mahkota Senja"},
  {tier:14,name:"Epik II",chance:0.80,item:"Relik Aurora"},
  {tier:15,name:"Legenda",chance:0.50,item:"Pedang Cahaya"},
  {tier:16,name:"Mitos",chance:0.20,item:"Inti Nebula"}
]; // Total peluang 100%; item hanya koleksi demo, tidak dapat ditukar.

const hash = s => crypto.createHash("sha256").update(s).digest("hex");
const randomToken = () => crypto.randomBytes(32).toString("hex");
function chooseTier() {
  const r = Math.random() * 100;
  let sum = 0;
  for (const t of TIERS) { sum += t.chance; if (r < sum) return t; }
  return TIERS[0];
}
async function currentUser(req) {
  const sid = req.cookies.sid, s = sid && sessions.get(sid);
  if (!s || s.expires < Date.now()) return null;
  const [rows] = await pool.execute("SELECT id,username,email,verified,points FROM users WHERE id=?", [s.userId]);
  return rows[0] || null;
}
async function auth(req,res,next) {
  try {
    const u = await currentUser(req);
    if (!u) return res.status(401).json({error:"Silakan masuk terlebih dahulu."});
    if (!u.verified) return res.status(403).json({error:"Verifikasi email terlebih dahulu."});
    req.user=u; next();
  } catch(e){next(e);}
}
async function adminOnly(ctx,next) {
  const id = String(ctx.from.id);
  if (owners.includes(id)) return next();
  const [rows] = await pool.execute("SELECT telegram_id FROM admins WHERE telegram_id=?", [id]);
  if (!rows.length) return ctx.reply("Akses ditolak. ID Telegram Anda bukan admin.");
  return next();
}
async function sendVerify(user, token) {
  const link = `${process.env.BASE_URL}/api/verify?token=${token}`;
  await mailer.sendMail({
    from:process.env.EMAIL_FROM,to:user.email,subject:"Konfirmasi akun CART3R Gacha",
    text:`Halo ${user.username}!\n\nKonfirmasi akun demo Anda melalui tautan ini:\n${link}\n\nPoin dan koleksi hanya untuk bersenang-senang. Tidak ada nilai uang, hadiah tunai, deposit uang asli, atau penarikan uang.`
  });
}

app.get("/api/tiers",(req,res)=>res.json({notice:"Peluang demo transparan. Koleksi tidak memiliki nilai uang.",tiers:TIERS}));
app.post("/api/register",limiter,async(req,res,next)=>{
  try{
    const username=String(req.body.username||"").trim();
    const email=String(req.body.email||"").trim().toLowerCase();
    const password=String(req.body.password||"");
    if(!/^[a-zA-Z0-9_]{3,32}$/.test(username)) return res.status(400).json({error:"Nama pengguna harus 3-32 karakter."});
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({error:"Format email tidak valid."});
    if(password.length<10||password.length>72) return res.status(400).json({error:"Kata sandi harus 10-72 karakter."});
    const [r]=await pool.execute("INSERT INTO users(username,email,password_hash,points) VALUES(?,?,?,100)",[username,email,await bcrypt.hash(password,12)]);
    const token=randomToken();
    await pool.execute("INSERT INTO email_tokens(user_id,token_hash,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 30 MINUTE))",[r.insertId,hash(token)]);
    await sendVerify({username,email},token);
    res.status(201).json({message:"Akun dibuat. Periksa email dan klik tautan verifikasi. Bonus awal: 100 poin virtual."});
  }catch(e){if(e.code==="ER_DUP_ENTRY")return res.status(409).json({error:"Nama pengguna atau email sudah digunakan."});next(e);}
});
app.get("/api/verify",async(req,res,next)=>{
  try{
    const token=String(req.query.token||"");
    if(!/^[a-f0-9]{64}$/.test(token))return res.status(400).send("Tautan verifikasi tidak valid.");
    const [rows]=await pool.execute("SELECT user_id FROM email_tokens WHERE token_hash=? AND expires_at>UTC_TIMESTAMP()",[hash(token)]);
    if(!rows.length)return res.status(400).send("Tautan kedaluwarsa atau sudah digunakan.");
    await pool.execute("UPDATE users SET verified=1 WHERE id=?",[rows[0].user_id]);
    await pool.execute("DELETE FROM email_tokens WHERE user_id=?",[rows[0].user_id]);
    res.redirect("/?verified=1");
  }catch(e){next(e);}
});
app.post("/api/login",limiter,async(req,res,next)=>{
  try{
    const login=String(req.body.login||"").trim().toLowerCase();
    const [rows]=await pool.execute("SELECT * FROM users WHERE email=? OR username=?",[login,login]);
    const u=rows[0];
    if(!u||!(await bcrypt.compare(String(req.body.password||""),u.password_hash)))return res.status(401).json({error:"Data masuk tidak cocok."});
    if(!u.verified)return res.status(403).json({error:"Verifikasi email sebelum masuk."});
    const sid=randomToken();sessions.set(sid,{userId:u.id,expires:Date.now()+7*86400000});
    res.cookie("sid",sid,{httpOnly:true,sameSite:"strict",secure:process.env.NODE_ENV==="production",maxAge:7*86400000});
    res.json({user:{username:u.username,email:u.email,points:u.points}});
  }catch(e){next(e);}
});
app.post("/api/logout",(req,res)=>{sessions.delete(req.cookies.sid);res.clearCookie("sid");res.json({message:"Anda telah keluar."});});
app.get("/api/me",auth,(req,res)=>res.json({user:{username:req.user.username,email:req.user.email,points:req.user.points}}));
app.post("/api/pull",auth,async(req,res,next)=>{
  const conn=await pool.getConnection();
  try{
    await conn.beginTransaction();
    const [rows]=await conn.execute("SELECT points FROM users WHERE id=? FOR UPDATE",[req.user.id]);
    if(Number(rows[0].points)<10){await conn.rollback();return res.status(400).json({error:"Poin demo tidak cukup. Hubungi admin demo untuk pengisian poin virtual."});}
    const item=chooseTier();
    await conn.execute("UPDATE users SET points=points-10 WHERE id=?",[req.user.id]);
    await conn.execute("INSERT INTO pulls(user_id,tier,item_name) VALUES(?,?,?)",[req.user.id,item.tier,item.item]);
    await conn.commit();
    const [[u]]=await conn.execute("SELECT points FROM users WHERE id=?",[req.user.id]);
    res.json({item,points:u.points,message:"Hasil gacha demo berhasil. Koleksi tidak memiliki nilai uang."});
  }catch(e){await conn.rollback();next(e);}finally{conn.release();}
});
app.get("/api/history",auth,async(req,res,next)=>{
  try{const [rows]=await pool.execute("SELECT tier,item_name,created_at FROM pulls WHERE user_id=? ORDER BY id DESC LIMIT 20",[req.user.id]);res.json({history:rows});}catch(e){next(e);}
});

if(bot){
  bot.start(ctx=>ctx.reply("CART3R Gacha Bot aktif.\nPerintah: /id /balance /users\nAdmin: /addpoints ID_USER JUMLAH, /admins, /addadmin ID_TELEGRAM, /removeadmin ID_TELEGRAM\nPoin hanya virtual dan tidak dapat diuangkan."));
  bot.command("id",ctx=>ctx.reply(`ID Telegram Anda: ${ctx.from.id}`));
  bot.command("setupadmin",async ctx=>{
    if(!owners.includes(String(ctx.from.id)))return ctx.reply("Hanya pemilik bot yang dapat menjalankan setup.");
    await pool.execute("INSERT IGNORE INTO admins(telegram_id,added_by) VALUES(?,?)",[ctx.from.id,ctx.from.id]);
    ctx.reply("Anda sudah terdaftar sebagai admin bot.");
  });
  bot.command("balance",async ctx=>{
    const email=(ctx.message.text.split(" ")[1]||"").trim().toLowerCase();
    if(!email)return ctx.reply("Format: /balance email_pengguna");
    const [r]=await pool.execute("SELECT username,points FROM users WHERE email=?",[email]);
    ctx.reply(r.length?`${r[0].username}: ${r[0].points} poin virtual`:"Pengguna tidak ditemukan.");
  });
  bot.command("users",adminOnly,async ctx=>{
    const [r]=await pool.execute("SELECT id,username,email,points,verified FROM users ORDER BY id DESC LIMIT 20");
    ctx.reply(r.length?r.map(x=>`#${x.id} ${x.username} | ${x.email} | ${x.points} poin | verifikasi:${x.verified}`).join("\n"):"Belum ada pengguna.");
  });
  bot.command("addpoints",adminOnly,async ctx=>{
    const [,id,amount]=ctx.message.text.trim().split(/\s+/);
    const uid=Number(id), n=Number(amount);
    if(!Number.isSafeInteger(uid)||!Number.isSafeInteger(n)||n<1||n>1000000)return ctx.reply("Format: /addpoints ID_USER JUMLAH (1-1000000)");
    const conn=await pool.getConnection();
    try{
      await conn.beginTransaction();
      const [r]=await conn.execute("SELECT id FROM users WHERE id=? FOR UPDATE",[uid]);
      if(!r.length){await conn.rollback();return ctx.reply("ID pengguna tidak ditemukan.");}
      await conn.execute("UPDATE users SET points=points+? WHERE id=?",[n,uid]);
      await conn.execute("INSERT INTO point_ledger(user_id,telegram_admin_id,delta,reason) VALUES(?,?,?,'Pengisian poin demo oleh admin Telegram')",[uid,ctx.from.id,n]);
      await conn.commit();ctx.reply(`Berhasil menambahkan ${n} poin virtual ke pengguna #${uid}.`);
    }catch(e){await conn.rollback();throw e;}finally{conn.release();}
  });
  bot.command("addadmin",async ctx=>{
    if(!owners.includes(String(ctx.from.id)))return ctx.reply("Hanya pemilik bot yang dapat menambah admin.");
    const id=ctx.message.text.trim().split(/\s+/)[1];
    if(!/^\d{5,20}$/.test(id||""))return ctx.reply("Format: /addadmin ID_TELEGRAM");
    await pool.execute("INSERT IGNORE INTO admins(telegram_id,added_by) VALUES(?,?)",[id,ctx.from.id]);
    ctx.reply(`Admin ${id} ditambahkan.`);
  });
  bot.command("removeadmin",async ctx=>{
    if(!owners.includes(String(ctx.from.id)))return ctx.reply("Hanya pemilik bot yang dapat menghapus admin.");
    const id=ctx.message.text.trim().split(/\s+/)[1];
    if(!/^\d{5,20}$/.test(id||""))return ctx.reply("Format: /removeadmin ID_TELEGRAM");
    if(owners.includes(id))return ctx.reply("Pemilik utama tidak dapat dihapus dari daftar pemilik.");
    await pool.execute("DELETE FROM admins WHERE telegram_id=?",[id]);ctx.reply(`Admin ${id} dihapus.`);
  });
  bot.command("admins",adminOnly,async ctx=>{
    const [r]=await pool.execute("SELECT telegram_id FROM admins ORDER BY telegram_id");
    ctx.reply("Pemilik: "+owners.join(", ")+"\nAdmin tambahan: "+(r.map(x=>x.telegram_id).join(", ")||"Belum ada"));
  });
  bot.catch(err=>console.error("Telegram bot:",err));
  bot.launch().then(()=>console.log("Bot Telegram aktif")).catch(console.error);
  process.once("SIGINT",()=>bot.stop("SIGINT"));process.once("SIGTERM",()=>bot.stop("SIGTERM"));
}

app.use((err,req,res,next)=>{
  console.error(err);
  res.status(500).json({error:"Terjadi kesalahan server. Periksa log VPS."});
});
const port=Number(process.env.PORT||3000);
app.listen(port,()=>console.log(`CART3R Gacha berjalan di port ${port}`));

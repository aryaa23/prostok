"use strict";
const CFG = window.PROSTOK_CONFIG || {};
const MOCK = !CFG.anonKey || CFG.anonKey.includes("ISI_");
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const LOK = {gudang:"Gudang", workshop_andri:"Andri", workshop_riski:"Riski"};
const PS = ["PS3 21","PS3 25","PS4 Fat Hen 9","PS4 Fat Hen 11/12/13","PS4 Slim Hen 9","PS4 Slim Hen 11/12/13","PS4 Pro Hen 9","PS4 Pro Hen 11/12/13","PS5 SLIM DISC","PS5 SLIM DIGITAL"];
let session = JSON.parse(localStorage.getItem("prostok_session") || "null");
let masterItems = [], stokRows = [], lokasiAktif = "gudang";

/* ---------- RPC ---------- */
async function rpc(fn, body) {
  if (MOCK) return mockRpc(fn, body);
  const r = await fetch(`${CFG.supabaseUrl}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {apikey: CFG.anonKey, Authorization: `Bearer ${CFG.anonKey}`, "Content-Type": "application/json"},
    body: JSON.stringify(body)
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error((data && (data.message || data.hint)) || `Server error ${r.status}`);
  return data;
}
const token = () => session && session.token;

/* ---------- Mode contoh (anon key belum diisi) ---------- */
const mockDb = {
  stok: [
    ["PS4 Slim Hen 11/12/13","gudang",4],["PS5 SLIM DISC","gudang",0],["PS4 OM","gudang",12],
    ["Tas PlayBox","gudang",20],["Kabel Power 3m","gudang",15],["Android Tv","workshop_riski",1],
    ["TV TCL","workshop_riski",13],["TV Samsung","workshop_riski",4],["HDMI 32 INCH","workshop_riski",3],
    ["Monitor 25 Inch 120Hz MSI","workshop_andri",10],["HDMI 25 INCH","workshop_andri",20],
    ["Timer","workshop_andri",0],["Timer","workshop_riski",0]
  ].map(([item,lokasi,stok]) => ({item,lokasi,stok})),
  orders: [], mutasi: [], kurang: [], nextId: 1
};
function mockRpc(fn, b) {
  return new Promise(res => setTimeout(() => {
    if (fn === "login") return res({ok:true, token:"contoh", nama:b.p_nama, role:b.p_nama==="Fikri"?"owner":"admin"});
    if (fn === "check_session") return res({ok:true, nama:session.nama, role:session.role});
    if (fn === "logout" || fn === "change_pin") return res({ok:true});
    if (fn === "get_master") return res({ok:true, items:[...new Set([...PS,"PS3 OM","PS3 OP","PS4 OM","PS4 OP","Tas PlayBox","Timer","Kabel Power 3m","HDMI 25 INCH","HDMI 32 INCH","TV TCL","TV Samsung","Android Tv"])].sort(),
      lokasi:[{id:"gudang",nama:"Gudang"},{id:"workshop_andri",nama:"Workshop Andri"},{id:"workshop_riski",nama:"Workshop Riski"}]});
    if (fn === "get_stock") return res({ok:true, stok:mockDb.stok});
    if (fn === "list_orders") return res({ok:true, orders:mockDb.orders});
    if (fn === "list_mutations") return res({ok:true, mutasi:mockDb.mutasi});
    if (fn === "list_shortages") return res({ok:true, kekurangan:mockDb.kurang});
    if (fn === "create_mutation") {
      mockDb.mutasi.unshift({id:mockDb.nextId++, item:b.p_item, lokasi:b.p_workshop||"gudang",
        qty:["keluar","keluar_workshop"].includes(b.p_jenis)?-b.p_qty:b.p_qty, jenis:b.p_jenis, waktu:new Date().toISOString()});
      return res({ok:true});
    }
    if (fn === "create_order") {
      const p = b.p, need = kebutuhan(p), kurang = [];
      for (const n of need) {
        const row = mockDb.stok.find(s => s.item===n.item && s.lokasi===n.lokasi);
        const ada = row ? row.stok : 0;
        if (ada < n.qty) kurang.push({item:n.item, lokasi:n.lokasi, butuh:n.qty, stok:ada});
      }
      const id = mockDb.nextId++;
      const status = kurang.length ? "pending" : "selesai";
      if (!kurang.length) for (const n of need) {
        const row = mockDb.stok.find(s => s.item===n.item && s.lokasi===n.lokasi);
        if (row) row.stok -= n.qty;
        mockDb.mutasi.unshift({id:mockDb.nextId++, item:n.item, lokasi:n.lokasi, qty:-n.qty, jenis:"order", ref:"order:"+id, waktu:new Date().toISOString()});
      } else mockDb.kurang = kurang.map(k => ({order_id:id, item:k.item, lokasi:k.lokasi, kurang:k.butuh-k.stok, keterangan:"Stok kurang"}));
      mockDb.orders.unshift({id_order:id, tanggal:p.tanggal, customer:p.customer, workshop:p.workshop,
        paket:p.paket, merek_layar:p.merek_layar, ps:p.ps, qty:p.qty, status,
        keterangan:kurang.length ? "Stok kurang" : null});
      return res({ok:true, order_id:id, status, keterangan:kurang.length?"Stok kurang":null, kekurangan:kurang});
    }
    res({ok:false, error:"Fungsi tidak dikenal"});
  }, 150));
}

/* ---------- Aturan paket (cermin package_components + keputusan terkunci) ---------- */
function kebutuhan(p) {
  const ws = p.workshop, q = p.qty, out = [];
  const add = (item, lokasi, qty=q) => out.push({item, lokasi, qty});
  if (p.merek_layar === "Tanpa Layar") { /* tidak kurangi layar/HDMI/kabel */ }
  else if (p.merek_layar === "Bawa Layar Sendiri") {
    add(p.paket === "25" ? "HDMI 25 INCH" : "HDMI 32 INCH", ws); // 27" -> HDMI 32 (terkunci)
    add("Kabel Power 3m", "gudang");
  } else if (p.paket === "32") { add("TV " + p.merek_layar, ws); add("HDMI 32 INCH", ws); add("Kabel Power 3m", "gudang"); }
  else if (p.paket === "25") { add("Monitor 25 Inch 120Hz MSI", ws); add("HDMI 25 INCH", ws); }
  else if (p.paket === "27-144") add("Monitor 27 Inch 144Hz MSI", ws);
  else if (p.paket === "27-200") add("Monitor 27 Inch 200Hz MSI", ws);
  if (p.ps) add(p.ps, "gudang");
  for (const a of p.addons || []) add(a.nama, a.nama === "Timer" ? ws : "gudang", a.qty);
  const agg = {};
  for (const n of out) { const k = n.item + "|" + n.lokasi; agg[k] = agg[k] || {...n, qty:0}; agg[k].qty += n.qty; }
  return Object.values(agg);
}
/* Paket yang dikirim ke backend mengikuti package_components */
function paketBackend(paket, merek) {
  if (merek === "Tanpa Layar") return "tanpa-layar";
  if (merek === "Bawa Layar Sendiri") return "bawa-sendiri-" + (paket.startsWith("27") ? "27" : paket);
  return paket;
}

/* ---------- Login / sesi ---------- */
async function masuk(nama, pin) {
  const r = await rpc("login", {p_nama:nama, p_pin:pin});
  if (!r.ok) throw new Error(r.error || "Login gagal");
  session = {token:r.token, nama:r.nama, role:r.role};
  localStorage.setItem("prostok_session", JSON.stringify(session));
  tampilApp();
}
function keluar() {
  if (session) rpc("logout", {p_token:token()}).catch(()=>{});
  session = null; localStorage.removeItem("prostok_session");
  $("#app").hidden = true; $("#login").hidden = false;
}
$("#loginForm").addEventListener("submit", async e => {
  e.preventDefault(); $("#loginError").textContent = "";
  try { await masuk($("#loginNama").value, $("#loginPin").value); }
  catch (err) { $("#loginError").textContent = err.message; }
});
$("#logoutBtn").addEventListener("click", keluar);
$("#pinBtn").addEventListener("click", () => $("#pinDialog").showModal());
$("#pinCancel").addEventListener("click", () => $("#pinDialog").close());
$("#pinForm").addEventListener("submit", async e => {
  e.preventDefault(); $("#pinError").textContent = "";
  try {
    const r = await rpc("change_pin", {p_token:token(), p_pin_lama:$("#pinLama").value, p_pin_baru:$("#pinBaru").value});
    if (!r.ok) throw new Error(r.error || "Gagal ganti PIN");
    $("#pinDialog").close(); alert("PIN berhasil diganti.");
  } catch (err) { $("#pinError").textContent = err.message; }
});

/* ---------- Tab ---------- */
document.querySelectorAll("nav button").forEach(b => b.addEventListener("click", () => {
  document.querySelectorAll("nav button").forEach(x => x.classList.toggle("on", x === b));
  document.querySelectorAll(".tab").forEach(t => t.hidden = t.id !== "tab-" + b.dataset.tab);
  muat(b.dataset.tab);
}));

/* ---------- Order ---------- */
function addonRow() {
  const div = document.createElement("div"); div.className = "row addon";
  div.innerHTML = `<label>Add-on <select class="aNama"><option value="">—</option></select></label>
    <label style="flex:0 0 90px">Qty <input class="aQty" type="number" min="1" value="1"></label>`;
  isiSelect(div.querySelector(".aNama"), masterItems, true);
  div.addEventListener("change", preview);
  return div;
}
$("#addAddon").addEventListener("click", () => {
  if (document.querySelectorAll(".addon").length >= 3) return;
  $("#addons").appendChild(addonRow());
});
function bacaOrder() {
  const ws = document.querySelector("input[name=workshop]:checked");
  const paket = document.querySelector("input[name=paket]:checked")?.value || "", merek = $("#merek").value;
  return {
    customer: $("#customer").value.trim(),
    tanggal: new Date().toISOString().slice(0,10),
    workshop: ws ? ws.value : "",
    paket: paketBackend(paket, merek),
    paketUi: paket, merek_layar: merek,
    ps: $("#ps").value, qty: parseInt($("#qty").value, 10) || 0,
    addons: [...document.querySelectorAll(".addon")].map(r => ({
      nama: r.querySelector(".aNama").value, qty: parseInt(r.querySelector(".aQty").value,10)||0
    })).filter(a => a.nama && a.qty > 0)
  };
}
function preview() {
  const p = bacaOrder(), el = $("#preview");
  if (!p.workshop || !p.paketUi || !p.merek_layar || p.qty <= 0) { el.innerHTML = ""; return; }
  const salah = (p.paketUi === "32" && !["TCL","Samsung","Tanpa Layar","Bawa Layar Sendiri"].includes(p.merek_layar)) ||
    (p.paketUi !== "32" && !["MSI","Tanpa Layar","Bawa Layar Sendiri"].includes(p.merek_layar));
  if (salah) { el.innerHTML = "<strong>Merek layar tidak sesuai paket.</strong>"; return; }
  const need = kebutuhan({...p, paket:p.paketUi});
  el.innerHTML = "<strong>Stok yang berkurang:</strong><ul>" +
    need.map(n => `<li>${esc(n.item)} ×${n.qty} — ${esc(LOK[n.lokasi])}</li>`).join("") + "</ul>";
}
document.querySelectorAll("[data-step]").forEach(b => b.addEventListener("click", () => {
  b.dataset.step > 0 ? $("#qty").stepUp() : $("#qty").stepDown();
  preview();
}));
$("#orderForm").addEventListener("change", preview);
$("#orderForm").addEventListener("input", preview);

const antrean = () => JSON.parse(localStorage.getItem("prostok_antrean") || "[]");
function simpanAntrean(a) { localStorage.setItem("prostok_antrean", JSON.stringify(a)); bannerAntrean(); }
function bannerAntrean() {
  const n = antrean().length, b = $("#banner");
  if (MOCK) { b.hidden = false; b.textContent = "Mode contoh — publishable key belum diisi di config.js, data tidak tersimpan ke server."; return; }
  b.hidden = !n; b.textContent = n ? `${n} kiriman menunggu koneksi, akan dikirim otomatis.` : "";
}
async function kirimAntrean() {
  let a = antrean();
  for (const job of [...a]) {
    try { await rpc(job.fn, job.body); a = a.filter(j => j !== job); }
    catch { break; }
  }
  simpanAntrean(a);
}
window.addEventListener("online", kirimAntrean);

const orderLokal = () => JSON.parse(localStorage.getItem("prostok_order_lokal") || "{}");
async function prosesOrder(clientId, payload) {
  let r;
  try { r = await rpc("create_order", {p_token:token(), p_client_id:clientId, p:payload}); }
  catch (err) {
    if (err instanceof TypeError) { // offline: antre, client_id sama anti dobel
      const a = antrean(); a.push({fn:"create_order", body:{p_token:token(), p_client_id:clientId, p:payload}});
      simpanAntrean(a);
      return {ok:true, status:"pending", keterangan:"Offline — masuk antrean, dikirim saat koneksi kembali."};
    }
    throw err;
  }
  if (!r.ok) throw new Error(r.error || "Order gagal");
  if (r.order_id) {
    const m = orderLokal(); m[r.order_id] = {clientId, payload};
    localStorage.setItem("prostok_order_lokal", JSON.stringify(m));
  }
  return r;
}
function tampilHasil(r) {
  const kurang = (r.kekurangan || []).map(k =>
    `<li>${esc(k.item)} di ${esc(LOK[k.lokasi]||k.lokasi)}: butuh ${k.butuh}, stok ${k.stok}</li>`).join("");
  $("#orderResult").innerHTML = `<div class="result ${esc(r.status)}">
    <strong>${r.status === "selesai" ? "Selesai — stok sudah dipotong" : "Pending — stok belum dipotong"}</strong>
    ${r.order_id ? `<div>ID Order: ${esc(r.order_id)}</div>` : ""}
    ${r.keterangan ? `<div>${esc(r.keterangan)}</div>` : ""}
    ${kurang ? `<ul>${kurang}</ul>` : ""}</div>`;
}
$("#orderForm").addEventListener("submit", async e => {
  e.preventDefault(); $("#orderError").textContent = "";
  const p = bacaOrder();
  if (!p.workshop || !p.paketUi || !p.merek_layar || p.qty <= 0) {
    $("#orderError").textContent = "Workshop, paket, merek layar, dan qty wajib diisi."; return;
  }
  const {paketUi, ...payload} = p;
  if (diedit) payload.tanggal = diedit.tanggal;
  const btn = e.target.querySelector("button[type=submit]"); btn.disabled = true;
  try {
    let r;
    if (diedit) { // edit tidak diantre saat offline: harus langsung ketahuan berhasil atau tidak
      r = await rpc("edit_order", {p_token:token(), p_order_id:diedit.id_order, p:payload});
      if (!r.ok) throw new Error(r.error || "Edit gagal");
      stopEdit();
    } else r = await prosesOrder(crypto.randomUUID(), payload);
    tampilHasil(r); muat("order"); muat("stok");
  } catch (err) { $("#orderError").textContent = err.message; }
  btn.disabled = false;
});

/* ---------- Edit & batalkan ---------- */
let daftarOrder = [], diedit = null, dibatalkan = null;
function mulaiEdit(o) {
  const p = o.payload || {};
  diedit = o;
  $("#orderForm").reset(); $("#orderResult").innerHTML = ""; $("#orderError").textContent = "";
  const cek = (nama, nilai) => { const el = document.querySelector(`input[name=${nama}][value="${nilai}"]`); if (el) el.checked = true; };
  cek("workshop", p.workshop);
  // tanpa layar / bawa sendiri 27": ukuran tidak tersimpan, user pilih ulang
  cek("paket", String(p.paket || "").replace("bawa-sendiri-", ""));
  $("#customer").value = p.customer || ""; $("#merek").value = p.merek_layar || "";
  $("#ps").value = p.ps || ""; $("#qty").value = p.qty || 1;
  $("#addons").innerHTML = "";
  for (const a of p.addons?.length ? p.addons : [{}]) {
    const row = addonRow(); $("#addons").appendChild(row);
    if (a.nama) { row.querySelector(".aNama").value = a.nama; row.querySelector(".aQty").value = a.qty; }
  }
  $("#editBar").hidden = false; $("#editJudul").textContent = `Edit order #${o.id_order}`;
  $(".submitbar button").textContent = "Simpan perubahan";
  preview(); scrollTo(0, 0);
}
function stopEdit() {
  diedit = null;
  $("#orderForm").reset(); $("#addons").innerHTML = ""; $("#addons").appendChild(addonRow()); preview();
  $("#editBar").hidden = true; $(".submitbar button").textContent = "Proses order";
}
$("#editStop").addEventListener("click", stopEdit);
function mulaiBatal(o) {
  dibatalkan = o;
  $("#batalForm").reset(); $("#batalError").textContent = "";
  $("#batalJudul").textContent = `Batalkan order #${o.id_order}`;
  $("#balikWrap").hidden = o.status !== "selesai";
  $("#batalDialog").showModal();
}
$("#batalTutup").addEventListener("click", () => $("#batalDialog").close());
$("#batalForm").addEventListener("submit", async e => {
  e.preventDefault(); $("#batalError").textContent = "";
  const btn = e.target.querySelector("[type=submit]"); btn.disabled = true;
  try {
    const r = await rpc("cancel_order", {p_token:token(), p_order_id:dibatalkan.id_order,
      p_alasan:$("#batalAlasan").value, p_kembalikan:$("#batalBalik").checked});
    if (!r.ok) throw new Error(r.error || "Gagal membatalkan");
    if (diedit?.id_order === dibatalkan.id_order) stopEdit();
    $("#batalDialog").close(); $("#orderResult").innerHTML = ""; muat("order");
  } catch (err) { $("#batalError").textContent = err.message; }
  btn.disabled = false;
});
$("#orders").addEventListener("click", e => {
  const b = e.target.closest("[data-edit],[data-batal]"); if (!b) return;
  const o = daftarOrder.find(x => String(x.id_order) === (b.dataset.edit || b.dataset.batal));
  b.dataset.edit ? mulaiEdit(o) : mulaiBatal(o);
});

/* ---------- Muat data ---------- */
function isiSelect(sel, items, jaga) {
  const cur = jaga ? sel.value : "";
  sel.innerHTML = (jaga ? '<option value="">—</option>' : "") +
    items.map(i => `<option>${esc(i)}</option>`).join("");
  if (cur) sel.value = cur;
}
/* kapasitas rakit = komponen paling sedikit, pakai aturan paket yang sama dengan order */
function bisaRakit(stok, ws, paket) {
  const ada = n => (stok.find(s => s.item === n.item && s.lokasi === n.lokasi)?.stok || 0) / n.qty;
  const resep = (paket === "32" ? ["TCL","Samsung"] : ["MSI"]).map(merek_layar =>
    kebutuhan({workshop:ws, paket, merek_layar, qty:1}));
  const layar = resep.reduce((a, r) => a + Math.max(0, ada(r[0])), 0); // r[0] = layar
  return Math.max(0, Math.floor(Math.min(layar, ...resep[0].slice(1).map(ada))));
}
async function muatBeranda() {
  const [s, o, m] = await Promise.all([
    rpc("get_stock", {p_token:token()}), rpc("list_orders", {p_token:token()}), rpc("get_master", {p_token:token()})]);
  if (!s.ok || !o.ok || !m.ok) throw new Error(s.error || o.error || m.error);
  const barang = (m.items || []).filter(i => i.status === "HABIS" || i.status === "MENIPIS");
  const jml = st => barang.filter(i => i.status === st).length;
  $("#angka").innerHTML = [["Order pending", o.orders.filter(x => x.status === "pending").length],
    ["Barang habis", jml("HABIS")], ["Barang menipis", jml("MENIPIS")]]
    .map(([t, n]) => `<div class="${n ? "ada" : ""}"><b>${n}</b>${t}</div>`).join("");
  $("#rakit").innerHTML = '<div class="item kepala"><span class="grow">Paket</span><span class="andri">Andri</span><span class="riski">Riski</span></div>' +
    [["32",'32″'],["25",'25″'],["27-144",'27″ 144Hz'],["27-200",'27″ 200Hz']].map(([id, nama]) =>
      `<div class="item"><strong class="grow">${nama}</strong>${["workshop_andri","workshop_riski"].map(ws => {
        const n = bisaRakit(s.stok, ws, id); return `<span class="qty ${n ? "" : "nol"}">${n}</span>`; }).join("")}</div>`).join("");
  $("#restok").innerHTML = barang.sort((a, b) => a.status.localeCompare(b.status)).map(i =>
    `<div class="item"><div class="grow">${esc(i.nama)}</div><span class="tag ${i.status === "HABIS" ? "pending" : "tipis"}">${i.status === "HABIS" ? "Habis" : "Menipis"}</span></div>`).join("") ||
    '<div class="item">Semua stok aman.</div>';
}
async function muat(tab) {
  try {
    if (tab === "beranda") await muatBeranda();
    if (tab === "order") {
      const r = await rpc("list_orders", {p_token:token()});
      const lokal = orderLokal();
      daftarOrder = r.orders || [];
      $("#orders").innerHTML = daftarOrder.slice(0, 20).map(o => `
        <div class="item"><div class="grow">
          <strong>#${esc(o.id_order)} ${esc(o.customer || "-")}</strong>
          <small>${esc(o.paket)} · ${esc(o.merek_layar)}${o.ps ? " · " + esc(o.ps) : ""} · qty ${esc(o.qty)}${o.keterangan ? " · " + esc(o.keterangan) : ""}</small>
        </div>
        <span class="tag ${o.workshop === "workshop_andri" ? "andri" : "riski"}">${esc(LOK[o.workshop] || o.workshop || "")}</span>
        <span class="tag ${esc(o.status)}">${{selesai:"Selesai", pending:"Pending", batal:"Batal"}[o.status] || esc(o.status)}</span>
        ${o.bisa_ubah ? `<span class="aksi"><button type="button" data-edit="${esc(o.id_order)}">Edit</button> <button type="button" data-batal="${esc(o.id_order)}">Batalkan</button></span>` : ""}
        ${o.status === "pending" && lokal[o.id_order] ? `<button type="button" data-retry="${esc(o.id_order)}">Proses ulang</button>` : ""}
        </div>`).join("") || '<div class="item">Belum ada order.</div>';
      document.querySelectorAll("[data-retry]").forEach(b => b.addEventListener("click", async () => {
        const m = orderLokal()[b.dataset.retry]; b.disabled = true;
        try { tampilHasil(await prosesOrder(m.clientId, m.payload)); muat("order"); }
        catch (err) { $("#orderError").textContent = err.message; b.disabled = false; }
      }));
    }
    if (tab === "stok") {
      const r = await rpc("get_stock", {p_token:token()});
      stokRows = r.stok || []; renderStok();
    }
    if (tab === "mutasi") {
      const r = await rpc("list_mutations", {p_token:token()});
      $("#mutasi").innerHTML = (r.mutasi || []).slice(0, 30).map(m => `
        <div class="item"><div class="grow"><strong>${esc(m.item)}</strong>
        <small>${esc(m.jenis)} · ${esc(LOK[m.lokasi] || m.lokasi)}${m.ref ? " · " + esc(m.ref) : ""}</small></div>
        <span class="qty">${m.qty > 0 ? "+" : ""}${esc(m.qty)}</span></div>`).join("") ||
        '<div class="item">Belum ada mutasi.</div>';
    }
    if (tab === "opname") await muatOpname();
    if (tab === "kurang") {
      const r = await rpc("list_shortages", {p_token:token()});
      $("#kurang").innerHTML = (r.kekurangan || []).map(k => `
        <div class="item"><div class="grow"><strong>${esc(k.item || "-")}</strong>
        <small>Order #${esc(k.order_id)} · ${esc(LOK[k.lokasi] || k.lokasi || "")}</small></div>
        <span class="qty nol">kurang ${esc(k.kurang)}</span></div>`).join("") ||
        '<div class="item">Tidak ada kekurangan.</div>';
    }
  } catch (err) {
    if (/sesi/i.test(err.message)) keluar();
  }
}
function renderStok() {
  const cari = $("#cariStok").value.toLowerCase();
  const rows = stokRows.filter(s => s.lokasi === lokasiAktif && s.item.toLowerCase().includes(cari));
  $("#stokTotal").textContent = `${LOK[lokasiAktif]}: total ${rows.reduce((a,s)=>a+s.stok,0)} unit, ${rows.length} barang`;
  $("#stok").innerHTML = rows.map(s => `
    <div class="item"><div class="grow">${esc(s.item)}</div>
    <span class="qty ${s.stok===0?"nol":""}">${esc(s.stok)}</span></div>`).join("") ||
    '<div class="item">Tidak ada barang.</div>';
}
document.querySelectorAll("#lokasiSeg button").forEach(b => b.addEventListener("click", () => {
  lokasiAktif = b.dataset.lok;
  document.querySelectorAll("#lokasiSeg button").forEach(x => x.classList.toggle("on", x === b));
  renderStok();
}));
$("#cariStok").addEventListener("input", renderStok);

/* ---------- Mutasi ---------- */
$("#mJenis").addEventListener("change", e => {
  $("#mWorkshopWrap").hidden = !["kirim","masuk_workshop","keluar_workshop"].includes(e.target.value);
});
$("#mutasiForm").addEventListener("submit", async e => {
  e.preventDefault(); $("#mutasiError").textContent = "";
  const jenis = $("#mJenis").value;
  const body = {p_token:token(), p_jenis:jenis, p_item:$("#mItem").value,
    p_qty:parseInt($("#mQty").value,10)||0,
    p_workshop:["kirim","masuk_workshop","keluar_workshop"].includes(jenis) ? $("#mWorkshop").value : null};
  try {
    const r = await rpc("create_mutation", body);
    if (!r.ok) throw new Error(r.error || "Mutasi gagal");
    muat("mutasi"); muat("stok");
  } catch (err) {
    if (err instanceof TypeError) {
      const a = antrean(); a.push({fn:"create_mutation", body}); simpanAntrean(a);
      $("#mutasiError").textContent = "Offline — mutasi masuk antrean.";
    } else $("#mutasiError").textContent = err.message;
  }
});

/* ---------- Mulai ---------- */
async function tampilApp() {
  $("#login").hidden = true; $("#app").hidden = false;
  $("#who").textContent = `${session.nama} · ${session.role}`;
  bannerAntrean();
  const m = await rpc("get_master", {p_token:token()}).catch(() => ({items:[]}));
  masterItems = (m.items || []).map(i => typeof i === "string" ? i : i.nama);
  isiSelect($("#ps"), PS, true); $("#ps").firstChild.textContent = "Tanpa PS";
  isiSelect($("#mItem"), masterItems, false);
  if (!document.querySelector(".addon")) $("#addons").appendChild(addonRow());
  kirimAntrean().finally(() => { muat("beranda"); muat("order"); });
}
(async () => {
  bannerAntrean();
  if (session) {
    const r = await rpc("check_session", {p_token:token()}).catch(() => ({ok:false}));
    if (r.ok) { session.nama = r.nama; session.role = r.role; tampilApp(); }
    else keluar();
  }
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(()=>{});
})();

/* Opname: blind count, review, approve admin tidak terlibat */
let opnameAktif=null;
async function muatOpname(){
  const r=await rpc("opname_sessions_list",{p_token:token(),p_limit:50});
  const box=$("#opnameSesi");
  if(!r.ok){$("#opnameError").textContent=r.error||"Gagal memuat opname";return}
  box.innerHTML=(r.sesi||[]).map(s=>`<div class="item"><div><b>${s.lokasi}</b><small>${s.status} · ${s.pembuat} · ${s.waktu||""}</small></div><button type="button" class="ghost" data-opname-buka="${s.session_id}">Buka</button></div>`).join("")||'<p class="muted">Belum ada sesi opname.</p>';
  box.querySelectorAll("[data-opname-buka]").forEach(b=>b.onclick=()=>bukaOpname(b.dataset.opnameBuka));
}
async function bukaOpname(id){
  const r=await rpc("opname_list",{p_token:token(),p_session:id});
  if(!r.ok){$("#opnameError").textContent=r.error||"Gagal membuka sesi";return}
  opnameAktif=r;
  const draft=r.status==="draft", review=r.status==="review";
  $("#opnameDetail").innerHTML=`<h2>${r.lokasi} · ${r.status}</h2>`+
   r.items.map(i=>`<div class="item"><div><b>${i.item}</b><small>${i.kategori||""}${draft?"":" · sistem "+i.system_qty+" · selisih "+i.selisih}</small></div>
   ${draft?`<input type="number" min="0" inputmode="numeric" value="${i.counted_qty??""}" data-opname-item="${i.item}" aria-label="Hitungan ${i.item}">`:`<b>${i.counted_qty??"-"}</b>`}</div>`).join("")+
   (draft?'<button type="button" class="primary big" id="opnameSubmit">Kirim untuk disetujui</button>':"")+
   (review?'<div class="row"><button type="button" class="primary" id="opnameApprove">Setujui</button><button type="button" class="ghost" id="opnameReject">Tolak</button></div>':"");
  document.querySelectorAll("[data-opname-item]").forEach(inp=>inp.onchange=async()=>{
    const s=await rpc("opname_save",{p_token:token(),p_session:id,p_item:inp.dataset.opnameItem,p_counted:+inp.value});
    $("#opnameError").textContent=s.ok?"":(s.error||"Gagal menyimpan");
  });
  const sub=$("#opnameSubmit"); if(sub)sub.onclick=async()=>{
    const s=await rpc("opname_submit",{p_token:token(),p_session:id});
    if(!s.ok){$("#opnameError").textContent=s.error+(s.belum?` (${s.belum} item)`:"");return}
    await muatOpname(); bukaOpname(id);
  };
  const dec=async ok=>{
    const s=await rpc("opname_decide",{p_token:token(),p_session:id,p_approve:ok});
    if(!s.ok){$("#opnameError").textContent=s.error||"Gagal memutuskan";return}
    await muatOpname(); bukaOpname(id);
  };
  const ap=$("#opnameApprove"); if(ap)ap.onclick=()=>dec(true);
  const rj=$("#opnameReject"); if(rj)rj.onclick=()=>dec(false);
}
document.querySelectorAll("[data-opname-lokasi]").forEach(b=>b.onclick=async()=>{
  const r=await rpc("opname_start",{p_token:token(),p_location:b.dataset.opnameLokasi});
  if(!r.ok){$("#opnameError").textContent=r.error||"Gagal memulai opname";return}
  await muatOpname(); bukaOpname(r.session_id);
});

/* UI: tanggal overview + menu akun */
(()=>{const t=$("#tanggalHari");if(t)t.textContent=new Date().toLocaleDateString("id-ID",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
const btn=$("#userMenuBtn"),menu=$("#userMenu");
if(btn&&menu){btn.onclick=e=>{e.stopPropagation();menu.hidden=!menu.hidden;btn.setAttribute("aria-expanded",String(!menu.hidden))};
document.addEventListener("click",()=>{menu.hidden=true;btn.setAttribute("aria-expanded","false")})}})();

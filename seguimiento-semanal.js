/* OA 360 · Seguimiento semanal de una persona del equipo comercial (v1.29).
 * datosSemanaP(sb, persona, lunes, {meta, nombre})  → datos de la semana (mismo formato que seguimiento/datos_semana.py)
 * pdfSeguimientoP(jsPDF, D, logo)                    → documento jsPDF de una página, horizontal
 * Solo lectura: usa las tablas prospecto_acts y prospectos con los permisos de quien lo abre.
 */
(function (root) {
  "use strict";
  const TZH = -6, TERM = new Set(["ganado", "perdido", "descartado"]), POS = new Set(["interesado", "cita", "propuesta", "ganado"]);
  const PROC = ["conversacion", "diagnostico", "propuesta"];
  const OBJ = [
    ["competencia", "Es competencia", /también se dedica|tambien se dedica|somos proveedores|vendemos impresoras/],
    ["cuelga", "Cuelga o no deja hablar", /cuelga|colg[oó]/],
    ["proveedor", "Ya tiene proveedor o contrato", /contrato|proveedor|ya cuentan? con (el )?servicio|si (realizan|cuentan con) renta|ya rentan/],
    ["propio", "Tiene equipo propio o solo compra", /equipo propio|equipos propios|(solo|sólo|si) (realizan )?compra|no pueden realizar renta|esquema de venta|para venta/],
    ["decisor", "No llega a quien decide", /encargad|jef[ea]|canaliz|con qui[eé]n|recepcion|no se encuentra|validar|[aá]rea de sistemas|actividad de la instituci/],
    ["sin_necesidad", "No lo necesita por ahora", /por el momento|no cuenta(n)? con requerimient|siguiente a[nñ]o|m[aá]s adelante|no requieren/],
    ["info_correo", "Pide la información por correo", /carta|presentaci[oó]n por correo|por correo/]
  ];
  const TIP = { info_correo: "Salir con nombre del decisor y fecha de llamada", decisor: "Pedir nombre y extensión de sistemas o compras", proveedor: "Anotar cuándo vence el contrato", propio: "Ofrecer venta de seminuevas", sin_necesidad: "Seguimiento a 60–90 días", cuelga: "Reintentar otro día por WhatsApp", competencia: "Descartar" };
  const addD = (s, n) => { const d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const utc = s => new Date(Date.parse(s + "T00:00:00Z") - TZH * 3600e3).toISOString();
  const loc = f => new Date(Date.parse(f) + TZH * 3600e3); // usar getUTC*
  const dia = f => loc(f).toISOString().slice(0, 10);
  const hoy = () => new Date(Date.now() + TZH * 3600e3).toISOString().slice(0, 10);
  const days = (a, b) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5);
  const oracion = t => { t = String(t || "").replace(/\s+/g, " ").trim(); const L = t.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g, ""); if (L && L === L.toUpperCase()) t = t.toLowerCase().replace(/(^|[.!?]\s+)([a-záéíóúñ])/g, (m, a, b) => a + b.toUpperCase()); return t; };
  const clasifica = n => { n = String(n || "").toLowerCase(); for (const [k, nombre, re] of OBJ) if (re.test(n)) return [k, nombre]; return [null, null]; };

  async function todas(mk) { let out = [], from = 0; for (;;) { const { data, error } = await mk().range(from, from + 999); if (error) throw error; out = out.concat(data); if (data.length < 1000 || out.length >= 30000) return out; from += 1000; } }

  function resumen(acts, ini, fin) {
    const a = acts.filter(x => x._d >= ini && x._d <= fin), uno = a.filter(x => !x.masivo);
    const pd = {}, can = {}, res = {}, horas = {};
    const ce = {}, emp = r => new Set(uno.filter(x => r(x)).map(x => x.prospecto_id)).size;
    uno.forEach(x => {
      (pd[x._d] = pd[x._d] || new Set()).add(x.prospecto_id);
      const c = can[x.canal] = can[x.canal] || { n: 0, pos: 0 }; c.n++; if (POS.has(x.resultado)) c.pos++;
      const k = ce[x.canal] = ce[x.canal] || { e: new Set(), i: new Set() }; k.e.add(x.prospecto_id); if (POS.has(x.resultado)) k.i.add(x.prospecto_id);
      const h = loc(x.fecha).getUTCHours(); horas[h] = (horas[h] || 0) + 1;
    });
    const tel = uno.filter(x => x.canal === "telefono"); tel.forEach(x => res[x.resultado] = (res[x.resultado] || 0) + 1);
    const r = {
      contactos: uno.length, masivos: a.length - uno.length, empresas: new Set(uno.map(x => x.prospecto_id)).size,
      positivas: uno.filter(x => POS.has(x.resultado)).length,
      interesadas: emp(x => POS.has(x.resultado)), citas: emp(x => x.resultado === "cita"), cotizadas: emp(x => x.resultado === "propuesta"), cerradas: emp(x => x.resultado === "ganado"),
      por_dia: Object.fromEntries(Object.entries(pd).sort().map(([k, v]) => [k, v.size])), canales: can,
      llamadas: tel.length, llamadas_resultado: res, llamadas_contestadas: tel.filter(x => !["sin_respuesta", "enviado"].includes(x.resultado)).length,
      horas, sin_nota: uno.filter(x => !String(x.nota || "").trim()).length
    };
    Object.entries(ce).forEach(([k, v]) => { r.canales[k].emp = v.e.size; r.canales[k].int = v.i.size; });
    return r;
  }

  // Empresas (no contactos) interesadas, citadas, cotizadas y cerradas en un periodo, con desglose por canal y persona
  async function interesP(sb, desde, hasta, who) {
    const acts = await todas(() => { let q = sb.from("prospecto_acts").select("prospecto_id,fecha,canal,resultado,persona,masivo").gte("fecha", utc(desde)).lt("fecha", utc(addD(hasta, 1))).eq("masivo", false).neq("resultado", "nota"); return who ? q.eq("persona", String(who).toLowerCase()) : q; });
    const set = f => new Set(acts.filter(f).map(x => x.prospecto_id)).size, out = { interesadas: set(x => POS.has(x.resultado)), citas: set(x => x.resultado === "cita"), cotizadas: set(x => x.resultado === "propuesta"), cerradas: set(x => x.resultado === "ganado"), canales: {}, equipo: {} };
    const grp = (key, k, x) => { const g = out[key][k] = out[key][k] || { e: new Set(), i: new Set(), c: new Set() }; g.e.add(x.prospecto_id); if (POS.has(x.resultado)) g.i.add(x.prospecto_id); if (x.resultado === "propuesta") g.c.add(x.prospecto_id); };
    acts.forEach(x => { grp("canales", x.canal, x); grp("equipo", x.persona, x); });
    ["canales", "equipo"].forEach(key => Object.keys(out[key]).forEach(k => { const g = out[key][k]; out[key][k] = { emp: g.e.size, int: g.i.size, cot: g.c.size }; }));
    return out;
  }

  async function datosSemanaP(sb, who, lunes, opt = {}) {
    who = String(who).toLowerCase();
    const dom = addD(lunes, 6), lunAnt = addD(lunes, -7), H = hoy();
    const acts = await todas(() => sb.from("prospecto_acts").select("prospecto_id,fecha,canal,resultado,nota,masivo").eq("persona", who).neq("resultado", "nota").gte("fecha", utc(lunAnt)).order("fecha", { ascending: true }));
    acts.forEach(x => x._d = dia(x.fecha));
    const mias = await todas(() => sb.from("prospectos").select("id,empresa,mun,estado,prox,hitos,ult,notas").eq("resp", who));
    const P = new Map(mias.map(p => [p.id, p]));
    const faltan = [...new Set(acts.map(x => x.prospecto_id))].filter(id => !P.has(id));
    for (let i = 0; i < faltan.length; i += 150) { const { data, error } = await sb.from("prospectos").select("id,empresa,mun,estado,prox,hitos,ult,notas").in("id", faltan.slice(i, i + 150)); if (error) throw error; data.forEach(p => P.set(p.id, p)); }

    const esta = resumen(acts, lunes, dom), anterior = resumen(acts, lunAnt, addD(lunes, -1));
    const embudo = {};
    P.forEach(p => Object.entries(p.hitos || {}).forEach(([et, v]) => { const [d, q] = String(v).split("|"); if (q === who && d >= lunes && d <= dom) embudo[et] = (embudo[et] || 0) + 1; }));
    const sem = acts.filter(x => x._d >= lunes && x._d <= dom && !x.masivo), ultDe = new Map(); acts.forEach(x => ultDe.set(x.prospecto_id, x));
    const proceso = mias.filter(p => PROC.includes(p.estado)).map(p => {
      const u = ultDe.get(p.id), ult = ((p.ult || {}).d || "").slice(0, 10);
      return { empresa: p.empresa, mun: p.mun, estado: p.estado, prox: p.prox, ultimo: ult, dias_sin_contacto: ult ? days(ult, H) : null, nota: oracion(u ? u.nota : p.notas) };
    }).sort((a, b) => PROC.indexOf(b.estado) - PROC.indexOf(a.estado) || String(a.prox || "9999").localeCompare(String(b.prox || "9999")));
    const vivos = mias.filter(p => !TERM.has(p.estado) && p.estado !== "nuevo");
    const venc = vivos.filter(p => p.prox && p.prox < H).sort((a, b) => a.prox.localeCompare(b.prox)), edad = p => days(p.prox, H);
    const vencidos = { total: venc.length, edad: { "1-3": venc.filter(p => edad(p) <= 3).length, "4-7": venc.filter(p => edad(p) >= 4 && edad(p) <= 7).length, "8+": venc.filter(p => edad(p) >= 8).length },
      en_proceso: venc.filter(p => PROC.includes(p.estado)).map(p => ({ empresa: p.empresa, estado: p.estado, dias: edad(p) })),
      mas_atrasados: venc.slice(0, 8).map(p => ({ empresa: p.empresa, prox: p.prox, dias: edad(p) })) };
    const carta = new Map(); sem.forEach(x => { if (/carta/i.test(x.nota || "")) carta.set(x.prospecto_id, x.fecha); });
    const cartas = { enviadas: carta.size, con_seguimiento: [...carta].filter(([id, f]) => acts.some(y => y.prospecto_id === id && y.fecha > f)).length };
    const obj = {}; OBJ.forEach(([k, n]) => obj[k] = { clave: k, nombre: n, n: 0, ejemplos: [] });
    sem.forEach(x => {
      if (["no_interesa", "hablo", "dato_erroneo", "sin_respuesta"].includes(x.resultado) || (x.resultado === "enviado" && x.canal === "telefono")) {
        const [k] = clasifica(x.nota); if (k) { obj[k].n++; if (obj[k].ejemplos.length < 3) obj[k].ejemplos.push({ empresa: (P.get(x.prospecto_id) || {}).empresa || "", nota: oracion(x.nota).slice(0, 260) }); }
      }
    });
    const positivas = sem.filter(x => POS.has(x.resultado)).map(x => ({ empresa: (P.get(x.prospecto_id) || {}).empresa || "", canal: x.canal, resultado: x.resultado, fecha: x._d, nota: oracion(x.nota).slice(0, 260) }));
    const estados = {}; mias.forEach(p => estados[p.estado] = (estados[p.estado] || 0) + 1);
    return { persona: who, nombre: opt.nombre || who.split("@")[0], meta_dia: opt.meta || 25, generado: H, semana: { lunes, domingo: dom },
      esta, anterior, embudo, positivas, proceso, vencidos, sin_fecha: vivos.filter(p => !p.prox).length, cartas,
      objeciones: Object.values(obj).filter(o => o.n), asignadas: mias.length, estados };
  }

  // ---------- PDF de una página, horizontal ----------
  const NAVY = [22, 38, 61], MUT = [91, 107, 127], LINE = [221, 227, 234], SOFT = [243, 246, 249], C = [15, 140, 196], M = [200, 38, 106], OK = [15, 138, 95], Y = [226, 184, 0], YS = [255, 244, 194], WH = [255, 255, 255];
  const CAN = { telefono: ["Teléfono", C], whatsapp: ["WhatsApp", OK], email: ["Correo", Y], visita: ["Visita", NAVY], linkedin: ["LinkedIn", [232, 123, 164]], otro: ["Otro", MUT] };
  const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"], DL = ["D", "L", "M", "X", "J", "V", "S"];
  const corto = s => s ? +s.slice(8, 10) + " " + MES[+s.slice(5, 7) - 1] : "—";
  const pct = (a, b) => b ? Math.round(100 * a / b) : 0;
  const fmt = n => Number(n || 0).toLocaleString("es-MX");

  // Lectura automática: 4 frases como máximo, de lo más importante a lo menos
  function lectura(D) {
    const W = D.esta, A = D.anterior, meta = D.meta_dia * 5, nd = Object.keys(W.por_dia).length, out = [];
    const gan = [...new Set((D.positivas || []).filter(p => p.resultado === "ganado").map(p => p.empresa))];
    if (gan.length) out.push(`Cerró ${gan.length} cliente${gan.length > 1 ? "s" : ""} nuevo${gan.length > 1 ? "s" : ""}: ${gan.join(", ")}. Reconocerlo y repasar qué funcionó para repetirlo.`);
    const cs = Object.entries(W.canales), vol = cs.slice().sort((a, b) => b[1].n - a[1].n)[0], best = cs.filter(c => (c[1].emp || 0) >= 5).sort((a, b) => b[1].int / b[1].emp - a[1].int / a[1].emp)[0];
    const NC = { telefono: "el teléfono", whatsapp: "WhatsApp", email: "el correo", visita: "las visitas" };
    let a = `Actividad al ${pct(W.empresas, meta)}% de la meta (${W.empresas} de ${meta})`;
    if (A.empresas) a += `, ${W.empresas >= A.empresas ? "sube" : "baja"} ${Math.abs(pct(W.empresas - A.empresas, A.empresas))}% frente a la semana anterior`;
    a += nd < 5 ? `; trabajó prospección ${nd} de 5 días.` : ".";
    out.push(a);
    if (best && vol && best[0] !== vol[0]) out.push(`${NC[best[0]] || best[0]} consigue interés en el ${pct(best[1].int, best[1].emp)}% de las empresas y ${NC[vol[0]] || vol[0]} en el ${pct(vol[1].int, vol[1].emp)}%, pero usa más ${NC[vol[0]] || vol[0]}: mover volumen al canal que funciona.`.replace(/^./, c => c.toUpperCase()));
    else if (W.llamadas) out.push(`De ${W.llamadas} llamadas contestaron ${pct(W.llamadas_contestadas, W.llamadas)}%. ${W.interesadas} empresas mostraron interés y ${W.cotizadas} recibieron cotización.`);
    const pv = D.proceso.filter(p => !p.prox || p.prox < D.generado).length;
    const V = D.vencidos;
    if (pv) out.push(`${pv === D.proceso.length ? `Sus ${pv}` : `${pv} de sus ${D.proceso.length}`} empresas en proceso tienen el seguimiento vencido o sin fecha: es lo primero que hay que atender.${V.total ? ` Además, ${V.total} vencidos en total (${V.edad["8+"]} de más de 8 días).` : ""}`);
    else if (V.total) out.push(`${V.total} seguimientos vencidos, ${V.edad["8+"]} de más de 8 días: conviene limpiar (descartar o reprogramar) antes de llamar a nuevas.`);
    const ob = D.objeciones.slice().sort((x, y) => y.n - x.n)[0], nob = D.objeciones.reduce((t, o) => t + o.n, 0);
    if (ob && nob >= 4) out.push(`La objeción que más frena es «${ob.nombre.toLowerCase()}» (${ob.n} de ${nob}).${D.cartas.enviadas ? ` ${D.cartas.enviadas - D.cartas.con_seguimiento} de ${D.cartas.enviadas} cartas enviadas no tuvieron seguimiento.` : ""}`);
    else if (W.contactos && nob < 3) out.push(`Casi no anota por qué no avanzan las empresas: sin esas notas no se pueden trabajar las objeciones.`);
    if (out.length < 4 && D.proceso.length && !pv) out.push(`${D.proceso.length} empresas en proceso, todas con fecha de seguimiento.`);
    return out.slice(0, 4);
  }

  function preguntas(D) {
    const W = D.esta, t = W.canales.telefono || { emp: 0, int: 0 }, w = W.canales.whatsapp || { emp: 0, int: 0 }, nd = Object.keys(W.por_dia).length;
    return [nd < 5 ? `Trabajaste ${nd} de 5 días. ¿Qué te quitó tiempo?` : "¿Cómo organizas tu día para llegar a la meta?",
      t.emp && w.emp && pct(t.int, t.emp) > pct(w.int, w.emp) ? `Por teléfono consigues interés en el ${pct(t.int, t.emp)}% de las empresas y por WhatsApp en el ${pct(w.int, w.emp)}%. ¿Hacemos un bloque fijo de llamadas?` : D.proceso.length ? `Tienes ${D.proceso.length} en proceso: ¿cuál cierras primero y qué necesitas?` : "¿Qué te ayudaría a conseguir más respuestas?",
      `¿Cómo bajamos los ${D.vencidos.total} vencidos esta semana?`];
  }

  function pdfSeguimientoP(jsPDF, D, logo) {
    const d = new jsPDF({ unit: "mm", format: "letter", orientation: "landscape" });
    const PW = 279.4, PH = 215.9, X = 12, CW = PW - 2 * X, W = D.esta, meta = D.meta_dia, metaSem = meta * 5, V = D.vencidos;
    const fill = c => d.setFillColor(...c), col = c => d.setTextColor(...c), str = c => d.setDrawColor(...c), font = (s, b) => { d.setFont("helvetica", b ? "bold" : "normal"); d.setFontSize(s); };
    const T = (t, x, y, o) => d.text(String(t), x, y, o || {});
    const fit = (t, w) => { const o = String(t); if (d.getTextWidth(o) <= w) return o; let s = o; while (s.length > 3 && d.getTextWidth(s + "…") > w) s = s.slice(0, -1); return s.trimEnd() + "…"; };
    // tintas
    [C, M, Y, NAVY].forEach((c, i) => { fill(c); d.rect(i * PW / 4, 0, PW / 4, 2.2, "F"); });
    if (logo) d.addImage(logo, /^data:image\/jpe?g/i.test(logo) ? "JPEG" : "PNG", PW - X - 40, 7, 40, 13);
    font(20, 1); col(NAVY); T(`${D.nombre} · semana del ${corto(D.semana.lunes)} al ${corto(D.semana.domingo)}`, X, 15);
    font(9); col(MUT); T(`Seguimiento semanal · generado el ${corto(D.generado)} ${D.generado.slice(0, 4)} · OA 360`, X, 21);
    // KPIs
    const K = [[`${W.empresas}/${metaSem}`, `empresas · ${pct(W.empresas, metaSem)}% de la meta`, C], [W.llamadas, `llamadas · ${pct(W.llamadas_contestadas, W.llamadas)}% contestadas`, NAVY], [`${W.interesadas} · ${W.cotizadas}`, `empresas interesadas · cotizadas${W.cerradas ? " · " + W.cerradas + " cerradas" : ""}`, OK], [D.proceso.length, "empresas en proceso", OK], [V.total, "seguimientos vencidos", M]];
    const kw = (CW - 4 * 4) / 5; K.forEach(([v, l, c], i) => { const x = X + i * (kw + 4); fill(SOFT); d.roundedRect(x, 26, kw, 19, 2, 2, "F"); fill(c); d.rect(x, 26, kw, 1.2, "F"); font(17, 1); col(i === 4 ? M : NAVY); T(v, x + 4, 36.5); font(8); col(MUT); T(fit(l, kw - 7), x + 4, 41.5); });
    // tarjetas
    // Lectura
    const LE = lectura(D); fill([234, 244, 250]); d.roundedRect(X, 49, CW, 26, 2, 2, "F"); fill(C); d.rect(X, 49, 1.2, 26, "F"); font(9.5, 1); col(NAVY); T("Lectura", X + 5, 55);
    font(8); LE.forEach((t, i) => { const cx = X + 5 + (i % 2) * (CW / 2), cy = 60 + Math.floor(i / 2) * 8.5; fill(NAVY); d.circle(cx + 0.8, cy - 1, 0.7, "F"); col(NAVY); const L = d.splitTextToSize(t, CW / 2 - 10); d.text(L.slice(0, 2), cx + 3, cy, { lineHeightFactor: 1.15 }); });
    const gw = (CW - 2 * 5) / 3, r1 = 79, h1 = 62, r2 = r1 + h1 + 4, h2 = 58;
    const card = (x, y, w, h, t, sub, bg) => { if (bg) { fill(bg); d.roundedRect(x, y, w, h, 2.5, 2.5, "F"); } else { str(LINE); d.setLineWidth(0.3); d.roundedRect(x, y, w, h, 2.5, 2.5, "S"); } font(10.5, 1); col(bg ? [122, 91, 0] : NAVY); T(t, x + 4, y + 7); if (sub) { font(7.5); col(MUT); T(sub, x + w - 4, y + 7, { align: "right" }); } };
    // 1 días
    let x = X; card(x, r1, gw, h1, "Empresas por día", "meta " + meta);
    const dk = [0, 1, 2, 3, 4].map(i => addD(D.semana.lunes, i)), mx = Math.max(meta * 1.3, ...dk.map(k => W.por_dia[k] || 0));
    const bx = x + 6, bw = gw - 12, by = r1 + h1 - 10, bh = 34, slot = bw / 5;
    str(NAVY); d.setLineWidth(0.5); d.line(bx, by, bx + bw, by);
    dk.forEach((k, i) => { const v = W.por_dia[k] || 0, h = bh * v / mx, xx = bx + i * slot + slot * 0.18; fill(v < meta ? [135, 197, 226] : C); if (h) d.rect(xx, by - h, slot * 0.64, h, "F"); font(8.5, 1); col(v ? NAVY : M); T(v, xx + slot * 0.32, by - h - 1.5, { align: "center" }); font(7.5); col(MUT); const dd = new Date(k + "T12:00:00Z"); T(DL[dd.getUTCDay()] + " " + dd.getUTCDate(), xx + slot * 0.32, by + 4.5, { align: "center" }); });
    const my = by - bh * meta / mx; str(M); d.setLineWidth(0.4); d.setLineDashPattern([1.2, 1], 0); d.line(bx, my, bx + bw, my); d.setLineDashPattern([], 0);
    // 2 canales
    x += gw + 5; card(x, r1, gw, h1, "Canales", "empresas");
    const cs = Object.entries(W.canales).sort((a, b) => (b[1].emp || 0) - (a[1].emp || 0)).slice(0, 4), cm = Math.max(1, ...cs.map(c => c[1].emp || 0));
    cs.forEach(([k, v], i) => { const [n, c] = CAN[k] || [k, MUT], yy = r1 + 16 + i * 11, t = pct(v.int || 0, v.emp || 0); font(9, 1); col(NAVY); T(n, x + 4, yy + 2.5); font(7); col(t >= 10 ? OK : MUT); T(t + "% con interés", x + 4, yy + 6.3); fill(SOFT); d.rect(x + 28, yy, gw - 44, 4.5, "F"); fill(c); d.rect(x + 28, yy, (gw - 44) * (v.emp || 0) / cm, 4.5, "F"); font(9, 1); col(NAVY); T(v.emp || 0, x + gw - 4, yy + 3.6, { align: "right" }); });
    const RL = { sin_respuesta: "no contesta", hablo: "habló", enviado: "mensaje", interesado: "interesado", no_interesa: "no le interesa", propuesta: "propuesta", cita: "cita" };
    font(7.5); col(MUT); d.text(d.splitTextToSize("Llamadas: " + Object.entries(W.llamadas_resultado).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => (RL[k] || k) + " " + v).join(" · "), gw - 8), x + 4, r1 + h1 - 9);
    // 3 en proceso
    x += gw + 5; card(x, r1, gw, h1, "En proceso", "siguiente paso");
    const PC = { conversacion: Y, diagnostico: C, propuesta: OK };
    D.proceso.slice(0, 6).forEach((p, i) => { const yy = r1 + 15 + i * 5.6; fill(PC[p.estado] || MUT); d.circle(x + 5.5, yy - 1.1, 1.3, "F"); font(8.5, 1); col(NAVY); T(fit(p.empresa, gw - 32), x + 9, yy); const late = !p.prox || p.prox < D.generado; font(8, late); col(late ? M : MUT); T(p.prox ? corto(p.prox) : "sin fecha", x + gw - 4, yy, { align: "right" }); });
    if (!D.proceso.length) { font(9); col(MUT); T("Ninguna", x + 4, r1 + 16); }
    if (D.proceso.length > 6) { font(7.5); col(MUT); T(`+${D.proceso.length - 6} más en OA 360`, x + 9, r1 + 15 + 6 * 5.6); }
    font(7); [["conversación", Y], ["cita", C], ["propuesta", OK]].forEach(([n, c], i) => { fill(c); d.circle(x + 5.5 + i * 26, r1 + h1 - 5.5, 1.1, "F"); col(MUT); T(n, x + 8 + i * 26, r1 + h1 - 4.6); });
    // 4 objeciones
    x = X; card(x, r2, gw, h2, "Objeciones", "veces");
    const ob = D.objeciones.slice().sort((a, b) => b.n - a.n).slice(0, 4), om = Math.max(1, ...ob.map(o => o.n));
    ob.forEach((o, i) => { const yy = r2 + 15 + i * 11; font(8.5, 1); col(NAVY); T(fit(o.nombre, gw - 30), x + 4, yy); font(7.3); col(MUT); T(fit("> " + (TIP[o.clave] || ""), gw - 30), x + 4, yy + 4.2); fill(SOFT); d.rect(x + gw - 24, yy - 3, 12, 4, "F"); fill(M); d.rect(x + gw - 24, yy - 3, 12 * o.n / om, 4, "F"); font(9, 1); col(NAVY); T(o.n, x + gw - 4, yy, { align: "right" }); });
    if (!ob.length) { font(9); col(MUT); T("Sin objeciones registradas", x + 4, r2 + 16); }
    // 5 vencidos
    x += gw + 5; card(x, r2, gw, h2, "Vencidos", "de " + fmt(D.asignadas) + " asignadas");
    font(28, 1); col(M); T(fmt(V.total), x + 6, r2 + 24);
    const seg = [["1-3", [247, 185, 207]], ["4-7", [226, 85, 143]], ["8+", M]], tv = Math.max(1, V.total); let sx = x + 6; const sw = gw - 12;
    seg.forEach(([k, c]) => { const w = sw * V.edad[k] / tv; fill(c); if (w) d.rect(sx, r2 + 29, w, 4, "F"); sx += w; });
    seg.forEach(([k, c], i) => { const yy = r2 + 41 + i * 4.6; fill(c); d.circle(x + 7, yy - 1.1, 1.2, "F"); font(8.5); col(NAVY); T(k + " días", x + 10, yy); font(8.5, 1); T(V.edad[k], x + gw - 4, yy, { align: "right" }); });
    if (V.mas_atrasados[0]) { font(7.5); col(MUT); T(fit(`Más antiguo: ${V.mas_atrasados[0].empresa} (${V.mas_atrasados[0].dias} días)`, gw - 8), x + 4, r2 + h2 - 3); }
    // 6 preguntas + compromisos
    x += gw + 5; card(x, r2, gw, h2, "3 preguntas", "", YS);
    let yy = r2 + 14; font(8.5); col(NAVY); preguntas(D).forEach((q, i) => { const L = d.splitTextToSize(`${i + 1}. ${q}`, gw - 8); d.text(L, x + 4, yy); yy += L.length * 3.9 + 1.5; });
    yy = Math.max(yy + 1, r2 + h2 - 21); font(9, 1); col([122, 91, 0]); T("Compromisos", x + 4, yy); str([200, 170, 60]); d.setLineWidth(0.25); [1, 2, 3].forEach(i => d.line(x + 4, yy + i * 5.5, x + gw - 4, yy + i * 5.5));
    font(7); col(MUT); T("Fuente: OA 360 · Prospectos. Contactos de campaña masiva excluidos; objeciones clasificadas a partir de las anotaciones.", X, PH - 6);
    return d;
  }

  root.datosSemanaP = datosSemanaP; root.pdfSeguimientoP = pdfSeguimientoP; root.preguntasSeguimientoP = preguntas; root.lecturaSeguimientoP = lectura; root.interesP = interesP;
})(window);

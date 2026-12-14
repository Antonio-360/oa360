/* OA 360 · Informe comercial en PDF (versión gráfica, maqueta v2).
 *
 * Uso en el navegador (igual que el resto de OA 360, con jsPDF 2.5.1 cargado):
 *   const doc = informeComercialPDF(window.jspdf.jsPDF, R, logoDataUrl);
 *   doc.save("Informe_comercial_" + R.desde + "_" + R.hasta + ".pdf");
 *
 * R = {
 *   desde, hasta, hoy: "AAAA-MM-DD", persona: "Jessica" | "" (todo el equipo),
 *   contactadas, uno_a_uno, masivos, vencidos,            // los mismos de prosp_resumen
 *   embudo: {contactado, conversacion, diagnostico, propuesta, ganado},
 *   metas:  {contactado, conversacion, diagnostico, propuesta, ganado},   // metas mensuales
 *   canales: {email:{n,pos}, telefono:{n,pos}, whatsapp:{n,pos}, ...},
 *   dias: [{d:"AAAA-MM-DD", c:"telefono", n}],
 *   vencidosEdad: {"1-3":n, "4-7":n, "8+":n},              // NUEVO (falta en prosp_resumen)
 *   vencidosTop: [{empresa, prox, dias}],                  // NUEVO
 *   empresas: [{empresa, mun, estado, d, c, r, nota, prox, vencido, n}]   // NUEVO
 * }
 * Funciona aunque falten los tres campos nuevos: simplemente omite esas secciones.
 */
(function (root) {
  "use strict";
  // ---------- marca ----------
  const NAVY = [22, 38, 61], INK = [22, 38, 61], MUTED = [91, 107, 127], LINE = [221, 227, 234], SOFT = [238, 242, 246], WHITE = [255, 255, 255];
  const CYAN = [37, 146, 200], MAG = [215, 51, 116], YEL = [241, 210, 40], KEY = [58, 58, 58];
  const RED = [200, 38, 54], RED_SOFT = [252, 228, 231], OK = [15, 138, 95];
  const CANAL = {
    email: { l: "Correo", col: [42, 120, 214] }, telefono: { l: "Teléfono", col: [235, 104, 52] },
    whatsapp: { l: "WhatsApp", col: [27, 175, 122] }, visita: { l: "Visita", col: [237, 161, 0] },
    linkedin: { l: "LinkedIn", col: [232, 123, 164] }, otro: { l: "Otro", col: [74, 58, 167] }
  };
  const CORTA = { contactado: "Contactadas", conversacion: "Interesadas", diagnostico: "Citas", propuesta: "Cotizadas", ganado: "Clientes" };
  const ETAPAS = [["contactado", "Empresas contactadas"], ["conversacion", "Empresas interesadas"], ["diagnostico", "Diagnósticos / citas"], ["propuesta", "Propuestas enviadas"], ["ganado", "Clientes nuevos"]];
  const ESTADO = { nuevo: "Sin contactar", contactado: "Contactado", conversacion: "En conversación", diagnostico: "Diagnóstico", propuesta: "Propuesta", ganado: "Ganado", perdido: "Perdido", descartado: "Descartado" };
  const RES = { enviado: "Mensaje enviado", sin_respuesta: "No contesta", hablo: "Habló con alguien", interesado: "Interesado", cita: "Cita agendada", propuesta: "Propuesta enviada", ganado: "Cerró", no_interesa: "No le interesa", dato_erroneo: "Dato erróneo", nota: "Nota" };
  const POS = new Set(["interesado", "cita", "propuesta", "ganado"]);
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

  const fmt = n => Number(n || 0).toLocaleString("es-MX");
  const FMT = u => (/^data:image\/jpe?g/i.test(u) ? "JPEG" : "PNG");
  const pd = s => new Date(s.slice(0, 10) + "T12:00:00");
  const addD = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const largo = s => { const d = pd(s); return d.getDate() + " de " + MESES[d.getMonth()]; };
  const corto = s => { const d = pd(s); return d.getDate() + " " + MESES[d.getMonth()].slice(0, 3); };
  const periodo = (a, b) => { const A = pd(a), B = pd(b); if (a < "2001") return `Histórico hasta el ${largo(b)} de ${B.getFullYear()}`;
    if (A.getMonth() === B.getMonth() && A.getFullYear() === B.getFullYear()) return `Del ${A.getDate()} al ${B.getDate()} de ${MESES[B.getMonth()]} de ${B.getFullYear()}`;
    return `Del ${largo(a)} al ${largo(b)} de ${B.getFullYear()}`; };
  // Notas escritas en MAYÚSCULAS → tipo oración, más fáciles de leer.
  const oracion = t => { t = String(t || "").replace(/\s+/g, " ").trim(); const L = t.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g, "");
    if (L && L === L.toUpperCase()) t = t.toLowerCase().replace(/(^|[.!?]\s+)([a-záéíóúñ])/g, (m, a, b) => a + b.toUpperCase()); return t; };

  function informeComercialPDF(jsPDF, R, logo) {
    const d = new jsPDF({ unit: "mm", format: "letter" });
    const W = 215.9, H = 279.4, M = 14, CW = W - 2 * M;
    const E = R.embudo || {}, MT = R.metas || {};
    const IN = R.interes || { interesadas: E.conversacion || 0, cotizadas: E.propuesta || 0, cerradas: E.ganado || 0 };
    const quien = R.persona || "Todo el equipo";
    let page = 1;

    const fill = c => d.setFillColor(...c), stroke = c => d.setDrawColor(...c), color = c => d.setTextColor(...c);
    const font = (s, b) => { d.setFont("helvetica", b ? "bold" : "normal"); d.setFontSize(s); };
    const txt = (t, x, y, o) => d.text(String(t), x, y, o || {});
    const cmyk = (x, y, s) => { const q = s / 2 - 0.3; [[CYAN, 1, 0], [YEL, 0, 0], [MAG, 0, 1], [KEY, 1, 1]].forEach(([c, i, j]) => { fill(c); d.rect(x + i * (q + 0.6), y + j * (q + 0.6), q, q, "F"); }); };
    const pie = () => { stroke(LINE); d.setLineWidth(0.2); d.line(M, H - 12, W - M, H - 12); font(7.5); color(MUTED);
      txt(`OA 360 · Office Automation · Informe comercial · ${quien} · ${periodo(R.desde, R.hasta)}`, M, H - 7.5);
      txt("Página " + page, W - M, H - 7.5, { align: "right" }); };
    const cabecera = (titulo, sub) => { // páginas interiores
      if (logo) d.addImage(logo, FMT(logo), M, 9, 30, 9.7);
      font(15, 1); color(INK); txt(titulo, W - M, 15, { align: "right" });
      font(8.5); color(MUTED); txt(sub || `${quien} · ${periodo(R.desde, R.hasta)}`, W - M, 20, { align: "right" });
      fill(CYAN); d.rect(M, 23, CW / 4, 0.9, "F"); fill(MAG); d.rect(M + CW / 4, 23, CW / 4, 0.9, "F"); fill(YEL); d.rect(M + CW / 2, 23, CW / 4, 0.9, "F"); fill(KEY); d.rect(M + 3 * CW / 4, 23, CW / 4, 0.9, "F");
      return 31; };
    const nueva = (t, s) => { pie(); d.addPage(); page++; return cabecera(t, s); };
    const titulo = (t, x, y, sub) => { font(11.5, 1); color(INK); txt(t, x, y); if (sub) { font(8); color(MUTED); txt(sub, x, y + 4.6); } };

    // ================= PÁGINA 1 · PORTADA =================
    fill(WHITE); d.rect(0, 0, W, 44, "F");
    if (logo) d.addImage(logo, FMT(logo), M, 10, 64, 20.8);
    font(8, 1); color(MUTED); txt("INFORME COMERCIAL", W - M, 16, { align: "right", charSpace: 0.6 });
    font(8); txt("Generado el " + largo(R.hoy) + " de " + R.hoy.slice(0, 4), W - M, 21, { align: "right" });
    // banda navy
    fill(NAVY); d.rect(0, 40, W, 50, "F");
    [CYAN, MAG, YEL, KEY].forEach((c, i) => { fill(c); d.rect(i * W / 4, 90, W / 4, 1.6, "F"); });
    font(9, 1); color([143, 163, 189]); txt("AGENTE", M, 52, { charSpace: 0.5 });
    font(30, 1); color(WHITE); txt(quien, M, 65);
    font(13); color([201, 211, 223]); txt(periodo(R.desde, R.hasta), M, 74);
    const diasAct = new Set((R.dias || []).map(x => x.d)).size;
    const nDias = Math.round((pd(R.hasta) - pd(R.desde)) / 864e5) + 1;
    font(9.5); color([143, 163, 189]); txt(R.desde < "2001" ? `${diasAct} días con actividad registrada` : `${nDias} días del periodo · ${diasAct} con actividad registrada`, M, 81);
    // cifra protagonista a la derecha
    font(40, 1); color(WHITE); txt(fmt(R.contactadas), W - M, 68, { align: "right" });
    font(9); color([201, 211, 223]); txt("empresas contactadas", W - M, 75, { align: "right" });

    // KPIs (3 x 2)
    let y = 100;
    const kpis = [
      ["Empresas contactadas", R.contactadas, `meta del mes ${fmt(MT.contactado)} · ${Math.round(100 * (R.contactadas || 0) / (MT.contactado || 1))}%`, CYAN],
      ["Contactos uno a uno", R.uno_a_uno, "llamadas, WhatsApp, correos y visitas", MAG],
      ["Empresas interesadas", IN.interesadas, `${R.contactadas ? (100 * (IN.interesadas || 0) / R.contactadas).toFixed(1) : 0}% de las empresas contactadas`, OK],
      ["Cotizaciones enviadas", IN.cotizadas, `empresas cotizadas · meta del mes ${fmt(MT.propuesta)}`, YEL],
      ["Clientes cerrados", IN.cerradas, `meta del mes ${fmt(MT.ganado)}`, KEY],
      ["Seguimientos vencidos", R.vencidos, "pendientes de llamar · ver página 2", RED]
    ];
    const kw = (CW - 8) / 3, kh = 25;
    kpis.forEach(([l, v, s, c], i) => {
      const x = M + (i % 3) * (kw + 4), yy = y + Math.floor(i / 3) * (kh + 4), alerta = i === 5 && v > 0;
      fill(alerta ? RED : WHITE); stroke(alerta ? RED : LINE); d.setLineWidth(0.3); d.roundedRect(x, yy, kw, kh, 2.5, 2.5, "FD");
      if (!alerta) { fill(c); d.rect(x, yy + 2.5, 1.4, kh - 5, "F"); }
      font(8.5, 1); color(alerta ? WHITE : MUTED); txt(l, x + 5, yy + 7);
      font(24, 1); color(alerta ? WHITE : INK); txt(fmt(v), x + 5, yy + 17.5);
      font(7.3); color(alerta ? [255, 220, 225] : MUTED); txt(s, x + 5, yy + 21.8, { maxWidth: kw - 8 });
    });

    // Embudo con avance hacia la meta mensual
    y += 2 * kh + 4 + 11;
    const diaMes = pd(R.hasta).getDate(), diasMes = new Date(pd(R.hasta).getFullYear(), pd(R.hasta).getMonth() + 1, 0).getDate();
    const mesCompleto = R.desde.slice(8) === "01" && R.desde.slice(0, 7) === R.hasta.slice(0, 7);
    const ritmo = mesCompleto ? diaMes / diasMes : null; // fracción del mes transcurrida (solo si el periodo empieza el día 1)
    titulo(ritmo !== null ? "Embudo del mes: avance hacia cada meta" : "Embudo del periodo frente a la meta mensual", M, y, ritmo !== null ? `La barra completa es la meta mensual. La línea punteada marca dónde se debería ir al día ${diaMes} (${Math.round(ritmo * 100)}% del mes).` : "La barra completa es la meta mensual (como referencia: el periodo no es un mes desde el día 1).");
    y += 11;
    const funnelColors = [[134, 182, 239], [85, 152, 231], [42, 120, 214], [28, 92, 171], [16, 66, 129]];
    const lx = M, bx = M + 50, bw = CW - 50 - 34, bh = 8.5, gap = 6.4;
    ETAPAS.forEach(([k, l], i) => {
      const v = E[k] || 0, m = MT[k] || 0, p = m ? Math.min(1, v / m) : 0, yy = y + i * (bh + gap);
      // embudo dibujado: etiqueta con trapecio a la izquierda
      const inset = i * 3.2; fill(funnelColors[i]); d.lines([[44 - 2 * inset, 0], [-3.2, bh], [-(44 - 2 * inset - 6.4), 0]], lx + inset, yy, [1, 1], "F", true);
      font(7.6, 1); color(i < 2 ? INK : WHITE); txt(CORTA[k], lx + 22, yy + 5.6, { align: "center" });
      // barra de avance
      fill(SOFT); d.roundedRect(bx, yy, bw, bh, 1.5, 1.5, "F");
      if (p > 0) { fill(funnelColors[i]); d.roundedRect(bx, yy, Math.max(2, bw * p), bh, 1.5, 1.5, "F"); }
      if (ritmo !== null) { stroke(INK); d.setLineWidth(0.35); d.setLineDashPattern([0.8, 0.8], 0); d.line(bx + bw * ritmo, yy - 1.2, bx + bw * ritmo, yy + bh + 1.2); d.setLineDashPattern([], 0); }
      font(11, 1); color(INK); txt(fmt(v), bx + bw + 4, yy + 4.3);
      font(7.3); color(MUTED); txt(`de ${fmt(m)} · ${Math.round(p * 100)}%`, bx + bw + 4, yy + 8.3);
      if (i > 0) { const prev = E[ETAPAS[i - 1][0]] || 0; font(6.8); color(MUTED); txt(prev ? `${Math.round(100 * v / prev)}% de la etapa anterior` : "", bx + 2, yy - 1); }
    });
    y += 5 * (bh + gap) - 1;
    // lectura rápida
    const rr = ritmo === null ? 1 : ritmo;
    const enRitmo = ETAPAS.filter(([k]) => MT[k] && (E[k] || 0) / MT[k] >= rr).map(x => x[1].toLowerCase());
    const bajo = ETAPAS.filter(([k]) => MT[k] && (E[k] || 0) / MT[k] < rr).map(x => x[1].toLowerCase());
    fill(SOFT); d.roundedRect(M, y, CW, 16, 2, 2, "F"); font(8.5, 1); color(INK); txt("Lectura rápida", M + 4, y + 5.5);
    font(8); color(MUTED);
    txt((ritmo === null ? (enRitmo.length ? "Meta mensual ya alcanzada en: " + enRitmo.join(", ") + ". " : "") + "Comparado con la meta de un mes completo." : (enRitmo.length ? "Al ritmo o por encima: " + enRitmo.join(", ") + ". " : "") + (bajo.length ? "Por debajo del ritmo del mes: " + bajo.join(", ") + "." : "Todas las etapas van al ritmo del mes.")), M + 4, y + 10.5, { maxWidth: CW - 8 });
    pie();

    // ================= PÁGINA 2 · ACTIVIDAD =================
    d.addPage(); page++; y = cabecera("Actividad del periodo");
    // Canales
    titulo("Canales", M, y, "Empresas contactadas por canal y porcentaje que mostró interés");
    y += 10;
    const can = Object.entries(R.interes ? Object.fromEntries(Object.entries(R.interes.canales || {}).map(([k, v]) => [k, { n: v.emp, pos: v.int }])) : (R.canales || {})).sort((a, b) => b[1].n - a[1].n);
    const cmax = Math.max(1, ...can.map(([, v]) => v.n));
    const cbx = M + 26, cbw = CW - 26 - 46;
    can.forEach(([k, v], i) => {
      const yy = y + i * 13, C = CANAL[k] || { l: k, col: MUTED }, w = cbw * v.n / cmax, wp = cbw * v.pos / cmax, tasa = v.n ? 100 * v.pos / v.n : 0;
      fill(C.col); d.circle(M + 2, yy + 4, 1.6, "F"); font(9, 1); color(INK); txt(C.l, M + 5.5, yy + 5.3);
      fill(SOFT); d.roundedRect(cbx, yy, cbw, 8, 1.2, 1.2, "F");
      d.setGState(new d.GState({ opacity: 0.35 })); fill(C.col); d.roundedRect(cbx, yy, w, 8, 1.2, 1.2, "F"); d.setGState(new d.GState({ opacity: 1 }));
      if (v.pos) { fill(C.col); d.roundedRect(cbx, yy, Math.max(1.5, wp), 8, 1.2, 1.2, "F"); }
      font(8.5, 1); color(INK); txt(fmt(v.n), cbx + w + 2, yy + 5.5);
      // tasa
      font(14, 1); color(tasa >= 5 ? OK : INK); txt(tasa.toFixed(1) + "%", W - M - 18, yy + 6, { align: "right" });
      font(7); color(MUTED); txt(`${fmt(v.pos)} con interés`, W - M, yy + 6, { align: "right" });
    });
    y += can.length * 13 + 1;
    font(7); color(MUTED); txt("Barra clara: empresas contactadas.  Tramo intenso: empresas con interés (pidieron información, cita, cotización o cerraron).", cbx, y);
    if (can.length) { const best = can.slice().sort((a, b) => (b[1].pos / (b[1].n || 1)) - (a[1].pos / (a[1].n || 1)))[0], vol = can[0];
      if (best[0] !== vol[0]) { y += 5; font(8); color(INK); txt(`${(CANAL[vol[0]] || {}).l} concentra el volumen, pero ${(CANAL[best[0]] || {}).l.toLowerCase()} consigue más interés (${(100 * best[1].pos / best[1].n).toFixed(1)}% frente a ${(100 * vol[1].pos / vol[1].n).toFixed(1)}%).`, M, y); } }

    // Contactos por día (barras apiladas por canal)
    y += 12; titulo("Contactos por día", M, y, R.desde < addD(R.hasta, -61) ? "Uno a uno, apilados por canal · últimos 62 días del periodo" : "Uno a uno, apilados por canal");
    y += 9;
    const d0 = R.desde > addD(R.hasta, -61) ? R.desde : addD(R.hasta, -61);
    const days = []; for (let s = d0; s <= R.hasta && days.length < 62; s = addD(s, 1)) days.push(s);
    const by = {}; days.forEach(s => by[s] = {}); (R.dias || []).forEach(x => { if (by[x.d]) by[x.d][x.c] = (by[x.d][x.c] || 0) + x.n; });
    const tot = days.map(s => Object.values(by[s]).reduce((a, b) => a + b, 0)), tmax = Math.max(4, ...tot);
    const ch = 46, gx = M + 8, gw = CW - 8, slot = gw / days.length, barW = Math.min(14, slot * 0.62);
    const nice = Math.ceil(tmax / 10) * 10;
    font(6.5); color(MUTED); stroke(LINE); d.setLineWidth(0.15);
    for (let t = 0; t <= 2; t++) { const v = nice * t / 2, yy = y + ch - ch * v / nice; d.line(gx, yy, gx + gw, yy); txt(fmt(v), gx - 2, yy + 1, { align: "right" }); }
    const media = tot.filter(Boolean).length ? tot.reduce((a, b) => a + b, 0) / tot.filter(Boolean).length : 0;
    days.forEach((s, i) => {
      const x = gx + i * slot + (slot - barW) / 2, wd = pd(s).getDay(), fin = wd === 0 || wd === 6;
      let yy = y + ch;
      Object.keys(CANAL).forEach(k => { const n = by[s][k] || 0; if (!n) return; const h = ch * n / nice; fill(CANAL[k].col); d.rect(x, yy - h, barW, h, "F"); yy -= h; });
      const ancho = slot >= 7, paso = ancho ? 1 : Math.ceil(7 / slot);
      if (tot[i] && ancho) { font(8, 1); color(INK); txt(fmt(tot[i]), x + barW / 2, yy - 1.5, { align: "center" }); }
      if (ancho) { font(6.8, !fin); color(fin ? [170, 178, 190] : INK); txt(DIAS[wd], x + barW / 2, y + ch + 4, { align: "center" }); }
      if (i % paso === 0) { font(6.8); color(MUTED); txt(ancho ? String(pd(s).getDate()) : corto(s), x + barW / 2, y + ch + (ancho ? 7.5 : 4), { align: "center" }); }
    });
    if (media) { const yy = y + ch - ch * media / nice; stroke(MAG); d.setLineWidth(0.3); d.setLineDashPattern([1.2, 1], 0); d.line(gx, yy, gx + gw, yy); d.setLineDashPattern([], 0);
      }
    y += ch + 11;
    let lx2 = gx; Object.keys(CANAL).filter(k => (R.canales || {})[k]).forEach(k => { fill(CANAL[k].col); d.rect(lx2, y - 2.2, 2.6, 2.6, "F"); font(7.5); color(INK); txt(CANAL[k].l, lx2 + 4, y); lx2 += d.getTextWidth(CANAL[k].l) + 10; });
    if (media) { stroke(MAG); d.setLineWidth(0.3); d.setLineDashPattern([1.2, 1], 0); d.line(lx2, y - 0.9, lx2 + 6, y - 0.9); d.setLineDashPattern([], 0); font(7.5); color(MAG); txt(`promedio: ${media.toFixed(0)} contactos por día con actividad`, lx2 + 8, y); }

    // Seguimientos vencidos (en rojo)
    y += 8;
    const vh = 48;
    fill(RED_SOFT); stroke(RED); d.setLineWidth(0.5); d.roundedRect(M, y, CW, vh, 2.5, 2.5, "FD");
    fill(RED); d.roundedRect(M, y, 52, vh, 2.5, 2.5, "F"); d.rect(M + 48, y, 4, vh, "F");
    font(8.5, 1); color(WHITE); txt("SEGUIMIENTOS", M + 5, y + 9, { charSpace: 0.4 }); txt("VENCIDOS", M + 5, y + 13.5, { charSpace: 0.4 });
    font(34, 1); txt(fmt(R.vencidos), M + 5, y + 29);
    font(7.8); color([255, 220, 225]); txt("empresas con fecha de seguimiento", M + 5, y + 35); txt("ya pasada", M + 5, y + 38.5);
    if (R.vencidosEdad) { const ed = R.vencidosEdad, tv = Math.max(1, ed["1-3"] + ed["4-7"] + ed["8+"]); let sx = M + 5; const sw = 42;
      [["1-3", [255, 190, 200]], ["4-7", [255, 130, 150]], ["8+", WHITE]].forEach(([k, c]) => { const w = sw * ed[k] / tv; fill(c); d.rect(sx, y + 40.5, w, 2.6, "F"); sx += w; });
      font(6.6); color(WHITE); txt(`${ed["1-3"]} de 1-3 días · ${ed["4-7"]} de 4-7 · ${ed["8+"]} de 8+`, M + 5, y + 45.5); }
    const rx = M + 58;
    font(9.5, 1); color(RED); txt("Los más atrasados", rx, y + 8);
    font(7.5); color(MUTED); txt("Llamar primero a estas empresas", rx, y + 12.5);
    (R.vencidosTop || []).slice(0, 6).forEach((v, i) => {
      const yy = y + 19 + i * 4.9; font(8.3); color(INK);
      txt(d.splitTextToSize(v.empresa, CW - 58 - 44)[0], rx, yy);
      font(8, 1); color(RED); txt(`${v.dias} día${v.dias === 1 ? "" : "s"} tarde`, W - M - 4, yy, { align: "right" });
      font(7); color(MUTED); txt("tocaba el " + corto(v.prox), W - M - 26, yy, { align: "right" });
    });
    y += vh + 8;

    // Empresas con interés del periodo
    const pos = (R.empresas || []).filter(e => ["conversacion", "diagnostico", "propuesta", "ganado"].includes(e.estado));
    if (pos.length && y < H - 30) {
      titulo("Empresas interesadas", M, y); y += 5;
      pos.slice(0, Math.floor((H - 20 - y) / 5.6)).forEach((e, i) => { const yy = y + 4 + i * 5.6;
        fill(OK); d.circle(M + 1.5, yy - 1.2, 1.2, "F"); font(8.5, 1); color(INK); txt(d.splitTextToSize(e.empresa, 95)[0], M + 5, yy);
        font(8); color(OK); txt(ESTADO[e.estado] || e.estado, M + 115, yy);
        font(7.5); color(MUTED); txt(e.prox ? "próximo paso " + corto(e.prox) : "sin fecha de seguimiento", W - M, yy, { align: "right" }); });
    }
    pie();

    // ================= EMPRESAS CONTACTADAS =================
    const emps = (R.empresas || []).slice();
    if (emps.length) {
      const rank = e => (["ganado", "propuesta", "diagnostico", "conversacion"].includes(e.estado) ? 0 : e.vencido ? 1 : e.estado === "descartado" ? 3 : 2);
      emps.sort((a, b) => rank(a) - rank(b) || (b.d || "").localeCompare(a.d || ""));
      d.addPage(); page++; y = cabecera("Empresas contactadas", `${fmt(emps.length)} empresas · ${quien} · ${periodo(R.desde, R.hasta)}`);
      const cols = [[M, 60, "Empresa"], [M + 61, 24, "Estado"], [M + 86, 24, "Último contacto"], [M + 111, 55, "Última anotación"], [M + 167, CW - 167, "Seguimiento"]];
      const head = () => { fill(NAVY); d.rect(M, y, CW, 7, "F"); font(7.3, 1); color(WHITE); cols.forEach(([x, , t]) => txt(t, x + 2, y + 4.7)); y += 7; };
      head();
      font(6.6); color(MUTED); txt("Orden: empresas con interés, luego seguimientos vencidos (en rojo), luego el resto por fecha.", W - M, 28.4, { align: "right" });
      emps.forEach((e, i) => {
        font(7.2); const nota = d.splitTextToSize(oracion(e.nota) || "Sin anotación", cols[3][1] - 3).slice(0, 3);
        const nom = d.splitTextToSize(e.empresa, cols[0][1] - 4).slice(0, 2);
        const rh = Math.max(9, 3.4 + Math.max(nota.length, nom.length + 1) * 3.1);
        if (y + rh > H - 16) { pie(); d.addPage(); page++; y = cabecera("Empresas contactadas (continúa)"); head(); }
        if (e.vencido) { fill([253, 240, 242]); d.rect(M, y, CW, rh, "F"); fill(RED); d.rect(M, y, 1, rh, "F"); }
        else if (i % 2) { fill([248, 250, 252]); d.rect(M, y, CW, rh, "F"); }
        font(7.6, 1); color(INK); nom.forEach((t, j) => txt(t, M + 2.5, y + 4 + j * 3.3));
        font(6.6); color(MUTED); txt((e.mun || "") + (e.n > 1 ? ` · ${e.n} contactos` : ""), M + 2.5, y + 4 + nom.length * 3.3);
        // estado (chip)
        const positivo = ["conversacion", "diagnostico", "propuesta", "ganado"].includes(e.estado), desc = e.estado === "descartado";
        const ec = positivo ? OK : desc ? MUTED : CYAN; font(6.6, 1); const et = ESTADO[e.estado] || e.estado, tw = d.getTextWidth(et) + 4;
        stroke(ec); d.setLineWidth(0.3); d.roundedRect(cols[1][0] + 1.5, y + 1.6, tw, 4, 2, 2, "S"); color(ec); txt(et, cols[1][0] + 3.5, y + 4.5);
        // último contacto
        const C = CANAL[e.c] || { l: e.c, col: MUTED }; fill(C.col); d.circle(cols[2][0] + 2.8, y + 3.2, 1, "F");
        font(7.2, 1); color(INK); txt(C.l + " · " + corto(e.d), cols[2][0] + 5, y + 4.2);
        font(6.6); color(POS.has(e.r) ? OK : MUTED); txt(RES[e.r] || e.r, cols[2][0] + 2, y + 7.3);
        // nota
        font(7.2); color(INK); nota.forEach((t, j) => txt(t, cols[3][0] + 2, y + 4 + j * 3.1));
        // seguimiento
        if (e.vencido) { font(7.4, 1); color(RED); txt("Vencido", cols[4][0] + 2, y + 4.2); font(6.8); txt("tocaba " + corto(e.prox), cols[4][0] + 2, y + 7.4); }
        else if (e.prox) { font(7.4); color(INK); txt(corto(e.prox), cols[4][0] + 2, y + 4.2); }
        else { font(7); color(MUTED); txt("—", cols[4][0] + 2, y + 4.2); }
        stroke(LINE); d.setLineWidth(0.15); d.line(M, y + rh, W - M, y + rh);
        y += rh;
      });
      pie();
    }
    return d;
  }
  root.informeComercialPDF = informeComercialPDF;
  if (typeof module !== "undefined" && module.exports) module.exports = informeComercialPDF;
})(typeof window !== "undefined" ? window : globalThis);

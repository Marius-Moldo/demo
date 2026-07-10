// The mock demo's "PDF is generated and sent to the doctor" finale, lifted from
// final_registration_demo.html (#pdfscene, lines ~498-521 CSS / 976-1032 markup)
// and injected as a fullscreen overlay on the live portal. CSS custom properties
// from the mock are inlined so the overlay is self-contained.

import { sleep } from './actions.mjs';

const PDF_SCENE_CSS = `
  #pitch-pdfscene{position:fixed;inset:0;z-index:2147483000;background:#1f2937;display:flex;
    flex-direction:column;align-items:center;justify-content:center;gap:18px;
    font-family:'Inter',system-ui,sans-serif;animation:pitch-fadeUp .4s ease}
  #pitch-pdfscene .doc-banner{color:#d1fae5;font-size:19px;display:flex;align-items:center;gap:10px;font-weight:500}
  #pitch-pdfscene .doc-banner svg{width:26px;height:26px}
  #pitch-pdfscene .pdf{width:820px;height:855px;background:#fff;border-radius:6px;
    box-shadow:0 30px 70px rgba(0,0,0,.55);padding:34px 40px;
    transform:translateY(40px) scale(.96);opacity:0;transition:.7s cubic-bezier(.2,.7,.3,1);overflow:hidden}
  #pitch-pdfscene .pdf.in{transform:none;opacity:1}
  #pitch-pdfscene .pdf-h{display:flex;align-items:center;gap:12px;border-bottom:2px solid #059669;
    padding-bottom:14px;margin-bottom:14px}
  #pitch-pdfscene .logo{width:45px;height:45px;border-radius:8px;
    background:linear-gradient(135deg,#059669,#10b981);color:#fff;display:flex;align-items:center;
    justify-content:center;font-weight:800;font-size:17px}
  #pitch-pdfscene .pdf-h .t1{font-size:18px;font-weight:800;color:#111827}
  #pitch-pdfscene .pdf-h .t2{font-size:13.5px;color:#6b7280}
  #pitch-pdfscene .pdf-cols{display:grid;grid-template-columns:1fr 1fr;gap:32px}
  #pitch-pdfscene .pdf-sec{font-size:12.5px;font-weight:800;color:#047857;text-transform:uppercase;
    letter-spacing:.06em;margin:14px 0 5px;border-bottom:1px solid #d1fae5;padding-bottom:4px}
  #pitch-pdfscene .pdf-col>.pdf-sec:first-child{margin-top:0}
  #pitch-pdfscene .pdf-row{display:flex;font-size:13.5px;padding:2.5px 0;gap:8px}
  #pitch-pdfscene .pdf-row .k{width:46%;color:#6b7280;flex:none}
  #pitch-pdfscene .pdf-row .v{width:54%;color:#111827;font-weight:600}
  #pitch-pdfscene .transfer{display:flex;align-items:center;gap:14px;color:#9ca3af;font-size:17px}
  #pitch-pdfscene .transfer .pulse{width:12px;height:12px;border-radius:50%;background:#34d399;
    animation:pitch-pulse 1s infinite}
  @keyframes pitch-pulse{0%,100%{opacity:.4;transform:scale(.8)}50%{opacity:1;transform:scale(1.2)}}
  @keyframes pitch-fadeUp{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
`;

const SEND_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/></svg>';
const CHECK_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>';

const PDF_SCENE_HTML = `
  <div class="doc-banner" id="pitch-docbanner">${SEND_ICON} Registration is being sent to the LMU Frauenklinik …</div>
  <div class="pdf" id="pitch-pdf">
    <div class="pdf-h">
      <div class="logo">LMU</div>
      <div><div class="t1">Schwangerenregistrierung</div><div class="t2">LMU Klinikum · Frauenklinik · Aufnahme Geburtshilfe</div></div>
    </div>
    <div class="pdf-cols">
      <div class="pdf-col">
        <div class="pdf-sec">Patientin</div>
        <div class="pdf-row"><span class="k">Name</span><span class="v">Maja Schneider</span></div>
        <div class="pdf-row"><span class="k">Geburtsdatum</span><span class="v">14.08.1982</span></div>
        <div class="pdf-row"><span class="k">Adresse</span><span class="v">Theresienstr. 45, 80333 München</span></div>
        <div class="pdf-row"><span class="k">Telefon</span><span class="v">0171 2345678</span></div>
        <div class="pdf-row"><span class="k">Krankenkasse</span><span class="v">AOK Bayern</span></div>
        <div class="pdf-row"><span class="k">Versichertennr.</span><span class="v">A123456789</span></div>
        <div class="pdf-sec">Anamnese</div>
        <div class="pdf-row"><span class="k">Größe / Gewicht</span><span class="v">168 cm · 62 kg</span></div>
        <div class="pdf-row"><span class="k">Blutgruppe</span><span class="v">AB Rh positiv</span></div>
        <div class="pdf-row"><span class="k">Allergien</span><span class="v">Metamizol</span></div>
        <div class="pdf-row"><span class="k">Zustand nach Sectio</span><span class="v">Ja</span></div>
        <div class="pdf-sec">Impfungen / Serologie</div>
        <div class="pdf-row"><span class="k">Röteln</span><span class="v">Immunität anzunehmen</span></div>
        <div class="pdf-row"><span class="k">Chlamydien / Lues</span><span class="v">negativ / negativ</span></div>
      </div>
      <div class="pdf-col">
        <div class="pdf-sec">Schwangerschaft</div>
        <div class="pdf-row"><span class="k">Letzte Periode</span><span class="v">15.05.2025</span></div>
        <div class="pdf-row"><span class="k">Errechneter Termin</span><span class="v">19.02.2026</span></div>
        <div class="pdf-row"><span class="k">Aktuelle SSW</span><span class="v">12+0 (1. Trim.)</span></div>
        <div class="pdf-row"><span class="k">Gravida / Para</span><span class="v">1 / 1</span></div>
        <div class="pdf-sec">Versicherung</div>
        <div class="pdf-row"><span class="k">Status</span><span class="v">gesetzlich</span></div>
        <div class="pdf-sec">Behandelnde Ärzte &amp; Einwilligung</div>
        <div class="pdf-row"><span class="k">Frauenarzt</span><span class="v">Dr. med. Dirk Heiss</span></div>
        <div class="pdf-row"><span class="k">Hausarzt</span><span class="v">Dr. med. T. Berger</span></div>
        <div class="pdf-row"><span class="k">Einwilligung</span><span class="v">erteilt · digital signiert</span></div>
      </div>
    </div>
  </div>
  <div class="transfer" id="pitch-transfer"><span class="pulse"></span> Transferring to the practice system …</div>
`;

// Mock step-11 sequence: fade in → PDF flies in (1.4s) → received texts (2.2s) → remove.
export async function playPdfScene(ctx) {
  await ctx.page.evaluate(
    (css, html) => {
      const style = document.createElement('style');
      style.id = 'pitch-pdfscene-style';
      style.textContent = css;
      document.head.appendChild(style);
      const scene = document.createElement('div');
      scene.id = 'pitch-pdfscene';
      scene.innerHTML = html;
      document.body.appendChild(scene);
    },
    PDF_SCENE_CSS,
    PDF_SCENE_HTML
  );
  await sleep(250 / ctx.speed);
  await ctx.page.evaluate(() => document.getElementById('pitch-pdf').classList.add('in'));
  await sleep(1400 / ctx.speed);
  await ctx.page.evaluate(
    (checkIcon) => {
      document.getElementById('pitch-transfer').innerHTML =
        '<span class="pulse"></span> Received — the doctor opens the document.';
      document.getElementById('pitch-docbanner').innerHTML =
        checkIcon + ' At the practice: structured patient data, ready to import.';
    },
    CHECK_ICON
  );
  await sleep(2200 / ctx.speed);
  await ctx.page.evaluate(() => {
    document.getElementById('pitch-pdfscene')?.remove();
    document.getElementById('pitch-pdfscene-style')?.remove();
  });
}

import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export const BASE_URL = 'http://marius-pc:8010';
// Live stack is the MaternityOCR docker compose: backend :8001, OCR service :8002.
export const OCR_HEALTH_URL = 'http://localhost:8002/healthz';
export const BACKEND_HEALTH_URL = 'http://localhost:8001/healthz';
export const SERVICES_HINT =
  'docker compose up -d in /home/marius/Studium/HIP/codebase/MaternityOCR';

export const VIEWPORT = { width: 2560, height: 1440 };
export const FPS = 30;
export const FFMPEG_PATH = '/usr/bin/ffmpeg';
export const MAX_FINAL_SECONDS = 75;
// The real OCR wait is compressed to roughly this length in the final cut.
export const OCR_TIMELAPSE_TARGET_SECONDS = 4;

export const OUT_DIR = path.resolve(HERE, '../out');
export const PRESENTATION_DIR = '/home/marius/Studium/HIP/presentation';

const PORTAL_ASSETS =
  '/home/marius/Studium/HIP/codebase/Mutterpass-Registration-Portal/assets/ocr-example';
export const TEST_IMAGES = [1, 2, 3, 4].map(
  (n) => path.join(PORTAL_ASSETS, `mutterpass-seite-${n}.jpeg`)
);

function isoDateWeeksAgo(weeks) {
  const d = new Date();
  d.setDate(d.getDate() - weeks * 7);
  return d.toISOString().slice(0, 10);
}

// Demo form data. OCR fills patient identity/address/anamnesis/labs from the
// test images; everything below is what the scans do not contain.
export const DEMO_DATA = {
  mobile: '+49 171 2345678',
  insuranceStatus: 'gesetzlich',
  lastPeriodIso: isoDateWeeksAgo(22),
  pregnancyWeek: '22',
  gp: {
    name: 'Dr. med. Anna Weber',
    address: 'Leopoldstr. 12, 80802 München',
    phone: '089 1234567',
  },
  midwife: {
    name: 'Hebamme Maria Schulz',
    phone: '089 7654321',
    address: 'Schellingstr. 5, 80799 München',
  },
};

// ---------------------------------------------------------------------------
// Demo-choreography recording (record-demo.mjs) — mirrors final_registration_demo.html.
// Letzte Periode / ET / Krankenkasse / Versicherungsstatus come from the enriched
// OCR demo fixture, not from the recorder.

// Portal account shown logged in during the recording (created by the user;
// the password is intentionally not secret).
export const DEMO_ACCOUNT = {
  email: 'maja.schneider@gmail.com',
  password: '88888888',
};

export const DEMO_STORY = {
  ssw: '12',
  anfrage: {
    nachname: 'Schneider',
    vorname: 'Maja',
    email: 'maja.schneider@gmail.com',
    campus: 'Campus Großhadern',
    geburtsdatumIso: '1992-03-14',
    // Backend regex \+?\d{6,15} rejects inner spaces.
    telefon: '+491512345678',
    versicherungPill: 'Allgemein/ GKV',
    etIso: '2026-02-19',
    kindNummer: '2',
    frauenaerztin: 'Dr. med. Sabine Wagner',
    securityAnswer: '3',
  },
  mobil: '+49 171 2345678',
  gp: {
    name: 'Dr. med. Thomas Berger',
    address: 'Sendlinger Str. 8, 80331 München',
    phone: '089 11223344',
  },
  medication: {
    name: 'Magnesiumcitrat',
    zeitraum: 'seit 03/2025',
    dosierung: '1x täglich 300 mg',
  },
  kindBirthdayIso: '2026-02-19',
};

export const DEMO_LABELS = {
  landingHeading: 'Willkommen im Schwangerschaftsportal',
  cardPregnancy: 'Ihre Schwangerschaft',
  cardRegistration: 'Registrierung',
  labelEmail: 'E-Mail',
  sswAbbr: 'SSW',
  timelineMedical: 'Medizinische Termine',
  timelineBureaucratic: 'Bürokratische Termine',
  taskUltrasound1: 'Ultraschall-Screening I',
  taskBookAppointment: 'Termin vereinbaren',
  sswInput: 'Aktuelle Schwangerschaftswoche',
  markDone: 'Als erledigt markieren',
  taskAnfrage: 'Anfrage zur Entbindung',
  taskAnfrageButton: 'Termin vereinbaren',
  anfrageHeading: 'Anfrage zur Geburt in der LMU Frauenklinik',
  aptSurname: 'Nachname*',
  aptFirstName: 'Vorname*',
  aptEmail: 'E-Mail*',
  aptCampus: 'Wo möchten Sie sich zur Geburt anmelden?*',
  aptBirthDate: 'Geburtsdatum*',
  aptPhone: 'Telefonnummer*',
  aptInsurance: 'Wie sind Sie versichert?*',
  aptDueDate: 'Errechneter Entbindungstermin (ET)*',
  aptChildNumber: 'Das wievielte Kind erwarten Sie?*',
  aptMultiple: 'Handelt es sich bei der jetzigen Schwangerschaft',
  aptCsection: 'Hatten Sie einen Kaiserschnitt',
  aptPreviousBirth: 'Haben Sie bereits ein Kind in unserem Haus geboren?*',
  aptGynecologist: 'Wie heißt Ihre betreuende Frauenärztin',
  aptPreexisting: 'Haben Sie Vorerkrankungen?*',
  aptComplications: 'Wurden bei Ihnen Erkrankungen',
  aptBabyAnomalies: 'Wurden bei Ihrem Baby Auffälligkeiten',
  aptSecurity: 'Sicherheitsfrage',
  aptConsent: 'Ich erkläre mich mit dem Datenverwendungshinweis',
  aptSubmit: 'Anfrage absenden',
  aptSubmitted: 'Anfrage übermittelt',
  toRegistration: 'Zur Registrierung',
  labelMobile: 'Mobil / Handy',
  addMedication: 'Medikament hinzufügen',
  medPlaceholders: ['z.B. Folsäure', 'z.B. seit 01/2024', 'z.B. 1x täglich 5mg'],
  consentIncludeGyn: 'Frauenärztin / Frauenarzt in die Erklärung aufnehmen',
  kindBirthday: 'Geburtstag des Kindes',
  kindDocsView: 'Bürokratische Dokumente',
  authLogin: 'Anmelden',
  authEmailPlaceholder: 'ihre@email.de',
  authPasswordPlaceholder: 'Mindestens 8 Zeichen',
  tabConsentLabel: 'Einverständnis',
  nextButton: 'Weiter',
};

// German UI strings, mirrored from app/locales/de.py — targeting is text-based.
export const LABELS = {
  landingHeading: 'Willkommen im Schwangerschaftsportal',
  takePhoto: 'Foto aufnehmen',
  processImages: 'Bilder verarbeiten (',
  ocrReading: 'Mutterpass wird gelesen',
  scanBadge: 'Scan',
  tabPatientData: 'Patientendaten',
  tabAnamnese: 'Anamnese',
  tabPregnancy: 'Schwangerschaft',
  tabConsent: 'Einverständnis',
  tabSummary: 'Zusammenfassung',
  labelMobile: 'Mobil / Handy',
  gpHeading: 'Hausarzt / Hausärztin',
  labelInsurance: 'Versicherungsstatus',
  labelLastPeriod: 'Letzte Periode (1. Tag)',
  consentIncludeGp: 'Hausärztin / Hausarzt in die Erklärung aufnehmen',
  addInstitution: 'Institution / Arzt hinzufügen',
  midwifeOption: 'Hebamme',
  signButton: 'Unterschreiben',
  signDone: 'Fertig',
  signedBadge: 'Unterschrift erfasst',
  finishButton: 'Registrierung abschließen',
  savedToast: 'Registrierung erfolgreich gespeichert!',
  markDone: 'Als erledigt markieren',
  toggleAfterBirth: 'Nach der Geburt',
};

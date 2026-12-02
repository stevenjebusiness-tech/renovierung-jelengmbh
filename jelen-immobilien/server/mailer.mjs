// Optionale E-Mail-Benachrichtigung bei neuen Anfragen (SMTP über nodemailer).
// Aktiv nur, wenn SMTP_HOST, SMTP_USER, SMTP_PASS, MAIL_FROM und NOTIFY_TO gesetzt sind.
// Aus Gründen der Datensparsamkeit enthält die E-Mail nur eine Kurzinfo – die vollständige Anfrage steht im Admin-Bereich.
export function createMailer(env = process.env) {
  const required = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM', 'NOTIFY_TO'];
  const missing = required.filter((k) => !env[k]);
  const enabled = missing.length === 0;
  let transporter = null;

  async function getTransport() {
    if (transporter) return transporter;
    const nodemailer = (await import('nodemailer')).default;
    const port = Number(env.SMTP_PORT || 587);
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port,
      secure: port === 465,
      requireTLS: port !== 465, // STARTTLS erzwingen
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
      tls: { minVersion: 'TLSv1.2' }
    });
    return transporter;
  }

  return {
    enabled,
    missing,
    async notify(inquiry) {
      if (!enabled) return { sent: false, reason: 'nicht eingerichtet' };
      const adminUrl = env.SITE_URL ? `${env.SITE_URL.replace(/\/+$/, '')}/admin/` : '/admin/';
      const text = [
        'Neue Anfrage über die Website von JELEN Immobilien',
        '',
        `Anliegen: ${inquiry.anliegen}`,
        `Name: ${inquiry.vorname} ${inquiry.nachname}`,
        inquiry.objekttyp ? `Immobilientyp: ${inquiry.objekttyp}` : null,
        inquiry.ort ? `Ort: ${inquiry.ort}` : null,
        `Eingegangen: ${new Date(inquiry.createdAt).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' })}`,
        '',
        `Vollständige Anfrage im Admin-Bereich: ${adminUrl}`
      ].filter((l) => l !== null).join('\n');
      try {
        const t = await getTransport();
        await t.sendMail({ from: env.MAIL_FROM, to: env.NOTIFY_TO, subject: `Neue Anfrage: ${inquiry.anliegen}`, text });
        return { sent: true };
      } catch (err) {
        console.error('[mail] Versand fehlgeschlagen:', err.message);
        return { sent: false, reason: 'Versand fehlgeschlagen' };
      }
    }
  };
}

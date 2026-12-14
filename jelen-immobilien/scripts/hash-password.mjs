// Erzeugt einen scrypt-Hash für das Admin-Passwort (Ausgabe für ADMIN_PASSWORD_HASH).
// Aufruf: npm run hash-password   (Passwort wird verdeckt abgefragt)
import { hashPassword } from '../server/security.mjs';
import readline from 'node:readline';

function ask(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); };
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer); });
  });
}

const pw = process.argv[2] ?? await ask('Neues Admin-Passwort: ');
if (pw.length < 12) {
  console.error('Bitte ein Passwort mit mindestens 12 Zeichen verwenden.');
  process.exit(1);
}
console.log('\nADMIN_PASSWORD_HASH=' + (await hashPassword(pw)));
console.log('\nHinweis: Den Wert in einfache Anführungszeichen setzen, da er "$"-Zeichen enthält.');

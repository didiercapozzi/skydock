import { app, session } from 'electron'
import { z } from 'zod'

const en = {
  keepWhere: 'Where should SkyDock keep its work?',
  workWhere: 'Where should SkyDock work from now on?',
  development: 'This window shows a development server, which keeps its own folder.',
  working: 'SkyDock is working',
  keepWorking: 'Keep working',
  whatIsLost: 'What was finished stays; the rest has to be done again.',
  closing: { stops: 'Closing now stops it halfway.', anyway: 'Close anyway' },
  quitting: { stops: 'Quitting now stops it halfway.', anyway: 'Quit anyway' },
  installing: { stops: 'Installing now stops it halfway.', anyway: 'Install anyway' },
  moving: {
    stops: 'Choosing another folder now stops it halfway.',
    anyway: 'Choose another folder anyway'
  },
  unreachable: 'SkyDock cannot open its work folder',
  unreachableWhy:
    'If it is on a disk that is not plugged in, plug it in and try again. Nothing in it was touched.',
  stopped: 'SkyDock stopped by itself',
  tryAgain: 'Try again',
  anotherFolder: 'Choose another folder…',
  quit: 'Quit',
  aNewOne: 'A new SkyDock',
  isOut: (version: string, mine: string) => `SkyDock ${version} is out. This one is ${mine}.`,
  howOnMac: 'Download it, open it once, and drag it into Applications as before.',
  openPage: 'Open the page',
  nextTime: 'Next time',
  isReady: (version: string) => `SkyDock ${version} is ready to install.`,
  aMoment: 'It takes a moment and the board comes back where it was.',
  installNow: 'Install now',
  notInstalled: (version: string) => `SkyDock ${version} could not be installed.`,
  fromItsPage: 'Nothing was changed. The new version can be downloaded from its page.',
  close: 'Close'
}

const fr: typeof en = {
  keepWhere: 'Où SkyDock doit-il garder son travail ?',
  workWhere: 'Où SkyDock doit-il travailler désormais ?',
  development: 'Cette fenêtre montre un serveur de développement, qui garde son propre dossier.',
  working: 'SkyDock travaille',
  keepWorking: 'Continuer',
  whatIsLost: 'Ce qui est terminé reste ; le reste est à refaire.',
  closing: { stops: 'Fermer maintenant l’arrête à mi-chemin.', anyway: 'Fermer quand même' },
  quitting: { stops: 'Quitter maintenant l’arrête à mi-chemin.', anyway: 'Quitter quand même' },
  installing: {
    stops: 'Installer maintenant l’arrête à mi-chemin.',
    anyway: 'Installer quand même'
  },
  moving: {
    stops: 'Choisir un autre dossier maintenant l’arrête à mi-chemin.',
    anyway: 'Choisir un autre dossier quand même'
  },
  unreachable: 'SkyDock ne peut pas ouvrir son dossier de travail',
  unreachableWhy:
    'S’il est sur un disque qui n’est pas branché, branchez-le et réessayez. Rien n’y a été touché.',
  stopped: 'SkyDock s’est arrêté tout seul',
  tryAgain: 'Réessayer',
  anotherFolder: 'Choisir un autre dossier…',
  quit: 'Quitter',
  aNewOne: 'Un nouveau SkyDock',
  isOut: (version, mine) => `SkyDock ${version} est sorti. Celui-ci est ${mine}.`,
  howOnMac: 'Téléchargez-le, ouvrez-le une fois et glissez-le dans Applications comme avant.',
  openPage: 'Ouvrir la page',
  nextTime: 'La prochaine fois',
  isReady: (version) => `SkyDock ${version} est prêt à être installé.`,
  aMoment: 'Cela prend un instant et le tableau revient où il était.',
  installNow: 'Installer maintenant',
  notInstalled: (version) => `SkyDock ${version} n’a pas pu être installé.`,
  fromItsPage: 'Rien n’a changé. La nouvelle version peut être téléchargée depuis sa page.',
  close: 'Fermer'
}

const de: typeof en = {
  keepWhere: 'Wo soll SkyDock seine Arbeit aufbewahren?',
  workWhere: 'Wo soll SkyDock ab jetzt arbeiten?',
  development: 'Dieses Fenster zeigt einen Entwicklungsserver, der seinen eigenen Ordner hat.',
  working: 'SkyDock arbeitet',
  keepWorking: 'Weiterarbeiten',
  whatIsLost: 'Was fertig ist, bleibt; der Rest muss noch einmal gemacht werden.',
  closing: { stops: 'Schließen hält es jetzt mittendrin an.', anyway: 'Trotzdem schließen' },
  quitting: { stops: 'Beenden hält es jetzt mittendrin an.', anyway: 'Trotzdem beenden' },
  installing: {
    stops: 'Installieren hält es jetzt mittendrin an.',
    anyway: 'Trotzdem installieren'
  },
  moving: {
    stops: 'Einen anderen Ordner zu wählen hält es jetzt mittendrin an.',
    anyway: 'Trotzdem einen anderen Ordner wählen'
  },
  unreachable: 'SkyDock kann seinen Arbeitsordner nicht öffnen',
  unreachableWhy:
    'Wenn er auf einer Festplatte liegt, die nicht angeschlossen ist, schließen Sie sie an und versuchen Sie es erneut. Darin wurde nichts angerührt.',
  stopped: 'SkyDock wurde von selbst beendet',
  tryAgain: 'Erneut versuchen',
  anotherFolder: 'Anderen Ordner wählen…',
  quit: 'Beenden',
  aNewOne: 'Ein neues SkyDock',
  isOut: (version, mine) => `SkyDock ${version} ist da. Dieses hier ist ${mine}.`,
  howOnMac:
    'Laden Sie es herunter, öffnen Sie es einmal und ziehen Sie es wie bisher in Programme.',
  openPage: 'Seite öffnen',
  nextTime: 'Nächstes Mal',
  isReady: (version) => `SkyDock ${version} kann installiert werden.`,
  aMoment: 'Es dauert einen Moment, und das Board kommt zurück, wo es war.',
  installNow: 'Jetzt installieren',
  notInstalled: (version) => `SkyDock ${version} konnte nicht installiert werden.`,
  fromItsPage:
    'Es wurde nichts geändert. Die neue Version kann von ihrer Seite heruntergeladen werden.',
  close: 'Schließen'
}

const WORDS = { en, fr, de }

const languageSchema = z.enum(['en', 'fr', 'de']).catch('en')

const language = async () => {
  const [chosen] = await session.defaultSession.cookies.get({ name: 'skydock.lang' })
  return languageSchema.parse(chosen?.value ?? app.getLocale().slice(0, 2))
}

const words = async () => WORDS[await language()]

export { language, words }

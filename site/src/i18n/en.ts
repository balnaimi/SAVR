const en = {
  meta: {
    title: 'SAVR - Encrypted desktop backups for Linux',
    description:
      'Private, local-first backups with restic. Store encrypted snapshots, verify every byte, and restore what matters on Linux.'
  },
  brand: {
    name: 'SAVR',
    tagline: 'Store. Verify. Restore.'
  },
  language: {
    switchLabel: 'Arabic',
    switchAria: 'Switch language to Arabic'
  },
  theme: {
    system: 'System',
    light: 'Light',
    dark: 'Dark',
    toggleAria: 'Change theme (current: {{theme}})'
  },
  header: {
    homeAria: 'SAVR home',
    navAria: 'Main navigation',
    guide: 'Guide',
    download: 'Download',
    github: 'SAVR on GitHub'
  },
  footer: {
    tagline: 'Private backups for Linux, built on restic.',
    source: 'Source code',
    releases: 'Releases',
    docs: 'Documentation',
    license: 'GPL-3.0-or-later',
    personalUse: 'A personal project for my own needs, shared to learn and be useful.',
    privacy: 'No account. No telemetry.',
    builtOn: 'Built on the open-source restic engine.',
    version: 'Version {{version}}'
  },
  landing: {
    eyebrow: 'LINUX DESKTOP BACKUP',
    titleStart: 'Backups that',
    titleEmphasis: 'prove',
    titleEnd: 'they work.',
    subtitle:
      'Encrypt your folders with restic, verify the data, and rehearse a restore before you need it. SAVR is a private desktop app for Linux.',
    download: 'Download for Linux',
    readGuide: 'Read the guide',
    trustPrivate: 'No account',
    trustLocal: 'Encrypted locally',
    trustOffline: 'Local backups need no network',
    trustPersonal: 'Built for my own needs',
    screenshotAria: 'SAVR desktop application showing the backup home screen',
    chipEngine: 'restic engine',
    chipSchedule: 'Scheduled maintenance',
    promiseEyebrow: 'STORE. VERIFY. RESTORE.',
    promiseTitle: 'One app. Three promises.',
    promiseSubtitle:
      'A backup is more than a copy. SAVR makes storing, checking, and restoring part of one clear workflow.',
    storeTitle: 'Store what changed',
    storeBody:
      'Pick folders or file types. restic deduplicates unchanged data and compresses the rest, so every snapshot stays small.',
    verifyTitle: 'Check it. Rehearse it.',
    verifyBody:
      'Run repository checks on demand or on a schedule, then let a restore drill prove that a sample of your newest snapshot comes back intact.',
    restoreTitle: 'Restore what you need',
    restoreBody:
      'Browse snapshots, restore selected files, or mount the repository read-only. Files replaced by a restore are set aside, not lost.',
    featuresEyebrow: 'WHY SAVR',
    featuresTitle: 'Quietly serious about your data',
    featuresSubtitle:
      'The details that make backups easier to keep, easier to trust, and easier to learn.',
    featureEncryptedTitle: 'Encrypted before storage',
    featureEncryptedBody:
      'restic encrypts every repository on your machine. The password never goes to a SAVR server - there is no SAVR server.',
    featureDedupeTitle: 'Deduplication that survives edits',
    featureDedupeBody:
      'Unchanged data is stored once across snapshots. Optional compression runs after deduplication, so it never affects what can be saved.',
    featureVerifyTitle: 'Verification that rehearses restores',
    featureVerifyBody:
      'Schedule checks and restore drills per repository, with readable results and an optional sampled full-data check.',
    featureRestoreTitle: 'Restore without friction',
    featureRestoreBody:
      'Restore a whole snapshot or a selection, preview replaced files, and inspect the repository in a read-only mount.',
    featureRepositoriesTitle: 'Local and remote repositories',
    featureRepositoriesBody:
      'Use a local folder, SFTP, or REST. Keep several repositories and mirror a backup set to a second location.',
    featureScheduleTitle: 'Runs even when SAVR is closed',
    featureScheduleBody:
      'Per-set backup timers and per-repository maintenance timers run SAVR headlessly, catch up missed runs, and report desktop notifications.',
    privacyEyebrow: 'PRIVACY BY DESIGN',
    privacyTitle: 'The keys never leave your machine.',
    privacyBody:
      'Repository passwords stay with restic and your system keyring. SAVR has no account, no telemetry, and no cloud service of its own.',
    privacyPoint1: 'Encrypted locally with restic',
    privacyPoint2: 'No account, analytics, or third-party trackers',
    privacyPoint3: 'Repositories are normal restic folders',
    privacyPoint4: 'Local verification and restore work offline',
    priorTitle: 'Standing on open-source shoulders',
    priorBody:
      'SAVR uses restic and follows ideas from BorgBackup, Vorta, Kopia, Duplicati, and Backrest. This implementation is independent.',
    priorLink: 'Explore the source',
    showcaseEyebrow: 'INSIDE SAVR',
    showcaseTitle: 'Backups, clearly laid out',
    showcaseBody:
      'Home, backup sets, snapshots, health, and history live in one focused window, with Simple and Advanced modes and a built-in guide.',
    showcaseSnapshotsTitle: 'Snapshots in time',
    showcaseSnapshotsCaption:
      'Browse each snapshot, restore a selection, or inspect the repository without writing anything.',
    showcaseHealthTitle: 'Health and maintenance',
    showcaseHealthCaption:
      'Run repository checks and restore drills, schedule maintenance, and see retention previews for every backup set.',
    downloadEyebrow: 'DOWNLOAD',
    downloadTitle: 'Take SAVR for a spin',
    downloadBody:
      'Download the latest Linux AppImage and make it executable. SAVR is a desktop app, not a browser tab. Future updates can be checked and downloaded inside SAVR.',
    downloadButton: 'Download for Linux',
    releasesButton: 'All releases',
    downloadMeta: 'Linux x86_64 · AppImage · restic 0.20.0 bundled',
    installHint:
      'After downloading, run chmod +x savr-*.AppImage, then start the file. If FUSE is unavailable, use --appimage-extract-and-run.'
  },
  guide: {
    title: 'SAVR user guide',
    subtitle:
      'Install SAVR on Linux, connect a restic repository, and run your first verified backup.',
    backHome: 'Back to home',
    introTitle: 'A desktop app around restic',
    introBody:
      'SAVR stores snapshots in standard restic repositories. You can inspect them with restic, copy them to another disk, or open an existing repository in SAVR. The same walkthrough is built into the app: open Guide from the sidebar, or User guide on the first-run screen.',
    flowTitle: 'The basic workflow',
    storeTitle: 'Add a repository',
    storeBody:
      'Choose a local folder, an SFTP location, or a REST server. SAVR can initialize a new repository or use an existing restic repository.',
    verifyTitle: 'Create a backup set',
    verifyBody:
      'Pick folders, file types, and exclusions. Preview the selection, then run it now or let a systemd timer run it for you.',
    restoreTitle: 'Store, verify, restore',
    restoreBody:
      'Snapshots appear after the first run. Check the repository from Health, run a restore drill, browse a snapshot, and restore only what you need.',
    sectionsTitle: 'What SAVR can do',
    installTitle: 'Install the AppImage',
    installBody:
      'Download the latest AppImage from Releases, make it executable with chmod +x, and start it. The restic engine is bundled; you do not need to install restic separately.',
    repositoriesTitle: 'Several repositories',
    repositoriesBody:
      'Keep snapshots on more than one disk or server. Each repository has its own password, and every backup set is bound to one repository.',
    openExistingTitle: 'Existing restic repositories',
    openExistingBody:
      'Use an existing repository to open restic repositories. Backup sets and schedules from another backup application are not copied by SAVR and need to be recreated; your snapshots stay untouched.',
    mountTitle: 'Browse and mount',
    mountBody:
      'The Browse page can read a snapshot inside SAVR or mount the repository read-only through FUSE. The built-in browser can export files and folders without restoring them.',
    schedulesTitle: 'Scheduling and headless runs',
    schedulesBody:
      'Each backup set can have a systemd user timer, and each repository can schedule checks, restore drills, and optional pruning. Timers run SAVR with --run-set or --maintenance, so they work while the window is closed and catch up missed runs.',
    retentionTitle: 'Health, drills, and retention',
    retentionBody:
      'Repository checks, restore drills, maintenance schedules, retention previews, and pruning live on the Health page. Retention keeps the last, daily, weekly, and monthly snapshots you choose.',
    modesTitle: 'Simple and Advanced modes',
    modesBody:
      'Simple mode shows the essential backup, verify, and restore workflow. Advanced mode adds Browse, Activity, filters, compression, retention, repository tools, and maintenance. Switch at any time; your backups and passwords stay untouched.',
    securityTitle: 'Security and recovery',
    securityPassword:
      'The repository password is the only key. SAVR can remember it in the system keyring or in a private 0600 file for scheduled runs. There is no recovery key.',
    securityEncryption:
      'restic encrypts snapshot contents, file names, and repository metadata. The encryption key never leaves restic running on your machine.',
    securityLimits:
      'Keep a second copy of important repositories and run a restore drill regularly. A damaged repository or a forgotten password can make snapshots unrecoverable.',
    legacyTitle: 'Already using restic?',
    legacyBody:
      'SAVR stores snapshots in standard restic repositories. Add an existing repository with Use an existing repository and enter its password. Snapshot data stays compatible, but SAVR starts with its own app settings and schedules.',
    faqTitle: 'Questions',
    faq1Q: 'Does SAVR have a mobile or browser version?',
    faq1A:
      'No. SAVR is an Electron desktop application for Linux. There is no mobile app, web app, or browser version; this website only provides information and downloads.',
    faq2Q: 'Which Linux distributions are supported?',
    faq2A:
      'The AppImage targets x86_64 Linux with a modern desktop. Scheduling uses systemd user timers, and read-only mounting uses FUSE.',
    faq3Q: 'Can I keep using the restic command line?',
    faq3A:
      'Yes. Repositories are standard restic repositories. The restic version bundled with SAVR is included in each release.',
    faq4Q: 'Is my data uploaded anywhere?',
    faq4A:
      'Only when you configure a remote repository such as SFTP or REST. The update check contacts GitHub; SAVR has no telemetry.',
    faq5Q: 'How do I update SAVR?',
    faq5A:
      'SAVR checks GitHub for a newer release at startup, and Settings has Check for updates. When an update is available, SAVR can download the AppImage, verify its SHA-256 checksum, and offer Install and restart when running as an AppImage. You can also download releases manually.',
    faq6Q: 'I forgot my repository password. Can SAVR recover it?',
    faq6A:
      'No. restic encryption is not reversible. Use a password manager and keep a second copy of important repositories.',
    faq7Q: 'Will my existing restic backups work?',
    faq7A:
      'Yes. Your snapshots are stored in restic repositories. Add the repository location with Use an existing repository, and they become available.',
    faq8Q: 'Is there a simpler interface for basic use?',
    faq8A:
      'Yes. Simple mode keeps the core workflow and hides advanced pages and controls. Advanced mode exposes the full toolset. Switching modes only changes what you see; backups, passwords, and schedules are never modified.',
    faq9Q: 'Who is SAVR for?',
    faq9A:
      'Primarily for me. I built it for my own backup needs and to learn how to build software. It follows my own requirements and workflow; I can only design around the needs I know. It is not a general-purpose product meant to cover the needs of everyone. I published it in case someone else wants something similar or wants to learn from it.',
    docsLink: 'Read the documentation',
    license: 'License',
    version: 'Version {{version}}'
  }
}

export type MessageShape<T> = {
  [K in keyof T]: T[K] extends string ? string : MessageShape<T[K]>
}

export type Messages = MessageShape<typeof en>

export default en

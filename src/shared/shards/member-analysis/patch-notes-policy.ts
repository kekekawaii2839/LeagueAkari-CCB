// Official announcement topics that are not estimates of in-game power.
// These match recurring heading formats, never specific patches or row text.
export function isPatchAnnouncementHeading(heading: string) {
  return /^(?:(?:Normal Draft )?Queue Availability|Honor in Social Panel|Last Hit Indicators|Reporting Direct Messages|Ranked \d+s|(?:SR )?Ranked(?: \d{4})? Season(?: \d+)? End|Ranked Regalia|Parental Controls|(?:(?:Updated|Minimum) )?System Requirements|Team Voice(?: Chat)?|Replay Download Limits?|DJ Sona Interactive Music|Apex Duo Restrictions|Aegis of Valor|Summoner's Rift Clash\b.*|Scoreboard Cleanup)$/i.test(
    heading
  )
}

const LONG_BLOCK_WORDS = 70

/**
 * Turn segments of 6 seconds into paragraphs to read. A new one starts when the speaker changes,
 * and at the end of a sentence once a paragraph is long.
 */
export function toBlocks(segments) {
  const blocks = []
  segments.forEach(({ words }) => words.forEach((word) => {
    const block = blocks[blocks.length - 1]
    const sameSpeaker = block && block.speaker === word.speaker
    const full = sameSpeaker && block.words.length >= LONG_BLOCK_WORDS
      && /[.?!]$/.test(block.words[block.words.length - 1].w)
    if (sameSpeaker && !full) block.words.push(word)
    else blocks.push({ speaker: word.speaker, startsTurn: !sameSpeaker, words: [word] })
  }))
  return blocks
}

/** 3725 -> "1:02:05" */
export function formatTime(seconds) {
  const whole = Math.floor(seconds)
  const parts = [Math.floor(whole / 60) % 60, whole % 60].map((part) => String(part).padStart(2, '0'))
  return whole >= 3600 ? `${Math.floor(whole / 3600)}:${parts.join(':')}` : parts.join(':')
}

export const encodePcmToWav = (chunks, inputRate) => {
  const totalLength = chunks.reduce((total, chunk) => total + chunk.length, 0)
  const source = new Float32Array(totalLength)
  let offset = 0
  for (const chunk of chunks) { source.set(chunk, offset); offset += chunk.length }
  const targetRate = 16000
  const frameCount = Math.max(1, Math.ceil(source.length * targetRate / inputRate))
  const wav = new ArrayBuffer(44 + frameCount * 2)
  const view = new DataView(wav)
  const writeText = (position, text) => { for (let i = 0; i < text.length; i++) view.setUint8(position + i, text.charCodeAt(i)) }
  writeText(0, 'RIFF'); view.setUint32(4, 36 + frameCount * 2, true); writeText(8, 'WAVE'); writeText(12, 'fmt ')
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, targetRate, true)
  view.setUint32(28, targetRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true)
  writeText(36, 'data'); view.setUint32(40, frameCount * 2, true)
  let outputOffset = 44
  for (let i = 0; i < frameCount; i++) {
    const sourceIndex = Math.min(source.length - 1, Math.floor(i * inputRate / targetRate))
    const sample = Math.max(-1, Math.min(1, source[sourceIndex] || 0))
    view.setInt16(outputOffset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true)
    outputOffset += 2
  }
  return new Blob([wav], { type: 'audio/wav' })
}

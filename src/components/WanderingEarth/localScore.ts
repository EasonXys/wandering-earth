// Scope the preference to the current soundtrack, so a file selected for
// the old edit cannot silently replace the new music on first playback.
const trackKey = 'track:space-elevator'
export function localScore(change?: File | null) {
  return new Promise<File | undefined>((resolve, reject) => {
    const open = indexedDB.open('wandering-earth-score', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('music')
    open.onerror = () => reject(open.error)
    open.onblocked = () => reject(new Error('Local music store is busy'))
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction('music', change === undefined ? 'readonly' : 'readwrite')
      const music = tx.objectStore('music')
      const read = change === undefined ? music.get(trackKey) : undefined
      if (change === null) music.delete(trackKey)
      else if (change) music.put(change, trackKey)
      tx.oncomplete = () => resolve(read?.result)
      tx.onabort = () => reject(tx.error)
      db.close()
    }
  })
}

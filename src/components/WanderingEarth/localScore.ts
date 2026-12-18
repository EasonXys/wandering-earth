// Store at most one recording on this origin. A browser may disable storage
// (e.g. a private tab or file://); playback also works entirely in memory.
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
      const read = change === undefined ? music.get('track') : undefined
      if (change === null) music.delete('track')
      else if (change) music.put(change, 'track')
      tx.oncomplete = () => resolve(read?.result)
      tx.onabort = () => reject(tx.error)
      db.close()
    }
  })
}

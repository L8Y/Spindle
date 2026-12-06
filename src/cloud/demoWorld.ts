// Only for trying online mode while developing (npm run dev, then open /?cloud-demo,
// or /?cloud-demo&join=demo-link), and for a VITE_DEMO=1 build. Never part of the live site.
import { demoLength, makeDemoTrack } from '../audio/demo'
import { memoryApi, memoryWorld } from './memoryApi'
import { demoAdmin } from './config'

export function demoApi() {
  const w = memoryWorld()
  const asha = { id: 'user-asha', email: 'asha@example.com', name: 'Asha' }
  w.users.set(asha.id, asha)
  const path = `${asha.id}/rec-monsoon/a1`
  w.records.set('rec-monsoon', {
    id: 'rec-monsoon',
    owner: asha.id,
    title: 'Monsoon Tapes',
    artist: 'Asha',
    color: '#0d6f6b',
    accent: '#f2a516',
    finish: 'marble',
    coverPath: null,
    sides: { A: [{ id: 'a1', title: 'Monsoon Window', path, duration: demoLength(1) }], B: [] },
    pressedAt: new Date().toISOString(),
  })
  void makeDemoTrack(1).then((b) => w.files.set(path, b))
  w.playlists.set('pl-demo', {
    id: 'pl-demo',
    name: 'Truck stop mix',
    owner: asha.id,
    members: new Map([[asha.id, 'owner']]),
    records: [{ recordId: 'rec-monsoon', addedBy: asha.id }],
  })
  w.invites.set('demo-link', { playlistId: 'pl-demo', revoked: false })
  // sign-in is invite only: the demo admin (you@example.com unless VITE_DEMO_ADMIN says otherwise) is invited and runs the list, anyone else is turned away
  const me = { id: 'user-you', email: demoAdmin, name: demoAdmin.split('@')[0] }
  w.users.set(me.id, me)
  w.admins.add(me.id)
  w.inviteList = new Set(['asha@example.com', demoAdmin, 'ravi@example.com'])
  // someone already waiting for your yes
  w.requests.set('kiran@example.com', { name: 'Kiran', note: 'We met at the record fair in Bandra', at: new Date().toISOString(), declined: false })
  // every "emailed" code is 123456 here
  return memoryApi(w)
}

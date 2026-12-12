import { useState } from 'preact/hooks'
import { newId } from '../events/log'
import { Icon } from './Icon'
import { useApp } from './state'

export function Welcome() {
  const { data, record, saveSettings, now } = useApp()
  const [name, setName] = useState('')
  const finish = async (withName: boolean) => {
    if (withName && name.trim()) {
      await record([{ kind: 'profile', id: newId(), at: now().toISOString(), device: data!.settings.device, name: name.trim() }])
    }
    await saveSettings({ welcomed: true })
  }
  return (
    <section class="welcome" aria-labelledby="welcome-h">
      <div class="welcome-mark"><Icon name="sparkle" size={30} /></div>
      <h2 id="welcome-h">Welcome to your Exam Bank</h2>
      <p class="muted">Your questions, your pace, your progress toward the PLE.</p>
      <form onSubmit={(e) => { e.preventDefault(); void finish(true) }}>
        <label class="field">
          What should I call you?
          <input value={name} maxLength={40} autocomplete="given-name" placeholder="Your first name" onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        </label>
        <button type="submit" class="btn primary block" disabled={!name.trim()}>Continue</button>
        <button type="button" class="btn ghost block skip" onClick={() => void finish(false)}>Skip</button>
      </form>
    </section>
  )
}

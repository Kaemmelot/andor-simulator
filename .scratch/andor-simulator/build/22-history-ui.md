# 22: The history UI

**What to build:** the list of saved fights, and the gesture that makes opening one safe. The live
battle sits pinned at the top; selecting an entry previews it with a persistent banner; editing or
stepping it adopts it, and the fight you were on is autosaved on the way past — so no sequence of
clicks can lose a fight.

Spec: §13.7, §14.2, §14.5's mismatch notice, §14.7's actions.

**Blocked by:** 10, 13.

**Status:** ready-for-agent

- [ ] **History is its own scroll container** — a sticky third column at ≥1000 px, a full-screen sheet
      below it. **It never rides the page.**
- [ ] The live state is concatenated at the top of the list **in the UI** — that is what "pinned as the
      newest, special entry" means.
- [ ] **`origin` is visibly labelled**, because auto entries are the ones that can vanish.
- [ ] Selecting an entry opens a **preview with a persistent banner *Viewing «name»***; the live state
      is untouched. **Edits and steps are allowed while viewing**, and **the first mutating act adopts**
      — writing the outgoing live state to history as an autosave first. Adoption is a **non-event**.
- [ ] Actions: single delete, **Remove autosaves** (every `auto` **and** unnamed entry, leaving named
      autosaves alone), and clear all (everything except the live state).
- [ ] **Renaming an autosave is the "keep this" gesture** — it promotes the entry out of the counted set
      immediately and nothing else changes.
- [ ] **The mode filter is not persisted** — it resets to "all" on open, because a filter whose origin
      the user cannot see is how an entry appears to have been deleted.
- [ ] The **version-mismatch notice** keys off `aggregate.appVersion`, names **both** versions, offers a
      re-run beside the stored numbers, and is **informational — it never implies the stored numbers are
      wrong**.
- [ ] A higher-major entry loads **read-only**, with the message "saved by a newer version (1.3); reload
      to resume it". A drop warning **names what was dropped**, never a bare triangle.
- [ ] An entry saved with `aggregate: null` is legal and simply shows no numbers.

import { escapeHtml, selectInput, textInput } from './forms.js';
export const preferenceKey = (trail, source = 'verified') => source + ':' + trail.id;

export function preferenceButtons(trail, state, source = 'verified') {
  const key = preferenceKey(trail, source);
  const saved = state.favorites.some(item => item.key === key);
  const skipped = state.skipped.some(item => item.key === key);
  const common = `data-source="${source}" data-route-id="${escapeHtml(trail.id)}" data-route-name="${escapeHtml(trail.name)}"`;
  return `<button class="compare-toggle" type="button" data-trail-preference="favorites" ${common} aria-pressed="${saved}" aria-label="${saved ? 'Remove favorite' : 'Save favorite'} · ${escapeHtml(trail.name)}">${saved ? '★ Saved' : '☆ Save'}</button>
    <button class="compare-toggle" type="button" data-trail-preference="skipped" ${common} aria-pressed="${skipped}" aria-label="${skipped ? 'Undo skip' : 'Would skip'} · ${escapeHtml(trail.name)}">${skipped ? 'Undo skip' : 'Would skip'}</button>`;
}

export function explorePage(state, trails, params) {
  const options = { '': 'All parks', ...Object.fromEntries(trails.map(trail => [trail.parkCode, trail.park])) };
  return `<div class="intro explore-heading"><div><h1>Explore trails</h1><p>Find a hike that fits your group.</p></div>
    <a class="button secondary" href="#map">Open trail map</a></div>
    ${state.people.length ? '' : `<section class="card explore-setup"><div><h2>Set up your hiking profile</h2>
      <p>A nickname, fitness, and experience are enough to get group estimates.</p></div>
      <a class="button" href="#profile/setup">Set up profile</a></section>`}
    <form id="explore-filters" class="card explore-filters">
      ${textInput('query', 'Trail or park', params.get('q'), 'search', 'placeholder="Search trails or parks" maxlength="100"')}
      ${selectInput('park', 'Park', params.get('park'), options)}
      ${selectInput('distance', 'Distance', params.get('distance'), { '': 'Any distance', short: 'Under 2 mi', medium: '2 to 5 mi', long: 'Over 5 mi' })}
      ${selectInput('fit', 'Group fit', params.get('fit'), { '': 'Any fit', fits: 'Fits my group', easy: 'Easy', moderate: 'Moderate', hard: 'Hard', limit: 'Has a limit or concern' })}
    </form>
    <div class="explore-tabs" role="group" aria-label="Trail lists">
      ${[['all', 'Trails'], ['favorites', 'Favorites'], ['skipped', 'Would skip']].map(([id, label]) =>
        `<button class="compare-toggle" type="button" data-explore-tab="${id}" aria-pressed="${(params.get('list') || 'all') === id}">${label}</button>`).join('')}
    </div>
    <p class="compare-status" role="status"></p>
    <section id="explore-results" aria-label="Verified hiking routes"></section>`;
}

export function mountExplore(screen, state, trails, group, getFit, renderCard, signal) {
  const filters = screen.querySelector('#explore-filters');
  const results = screen.querySelector('#explore-results');
  let tab = screen.querySelector('[data-explore-tab][aria-pressed=true]')?.dataset.exploreTab ?? 'all';

  function draw() {
    const { query, park, distance, fit } = filters.elements;
    const text = query.value.trim().toLowerCase();
    for (const button of screen.querySelectorAll('[data-explore-tab]')) {
      button.setAttribute('aria-pressed', String(button.dataset.exploreTab === tab));
    }
    const chosen = tab === 'all' ? null : state[tab];
    const visible = trails.flatMap(trail => {
      const key = preferenceKey(trail);
      if (chosen ? !chosen.some(item => item.key === key) : state.skipped.some(item => item.key === key)) return [];
      if (text && !`${trail.name} ${trail.park}`.toLowerCase().includes(text)) return [];
      if (park.value && trail.parkCode !== park.value) return [];
      if (distance.value && distance.value !== (trail.miles < 2 ? 'short' : trail.miles <= 5 ? 'medium' : 'long')) return [];
      if (fit.value) {
        if (!group.length) return [];
        const match = getFit(trail);
        if (fit.value === 'fits' ? match.issues.length : fit.value === 'limit' ? !match.issues.length
          : match.rating?.toLowerCase() !== fit.value) return [];
      }
      return [trail];
    });
    const heading = tab === 'all' ? 'Verified hiking routes' : tab === 'favorites' ? 'Favorite trails' : 'Trails marked Would skip';
    results.innerHTML = `<h2>${heading}</h2>${visible.length ? `<div class="explore-grid">
      ${visible.map(trail => renderCard(trail)).join('')}</div>`
      : `<p class="card">${fit.value && !group.length ? 'Choose hikers to filter by group fit.'
        : tab !== 'all' && !chosen?.some(item => item.source === 'verified') ? 'This list is empty.' : 'No verified hikes match. Try changing the filters.'}</p>`}`;
  }

  screen.addEventListener('trail-preferences', draw, { signal });
  filters.addEventListener('submit', event => event.preventDefault());
  filters.addEventListener('input', draw);
  for (const button of screen.querySelectorAll('[data-explore-tab]')) {
    button.addEventListener('click', () => { tab = button.dataset.exploreTab; draw(); });
  }
  draw();
}

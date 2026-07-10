'use strict';

// ── DOM refs ──────────────────────────────────────────────────────────────────
const form          = document.getElementById('recipeForm');
const generateBtn   = document.getElementById('generateBtn');
const btnText       = generateBtn.querySelector('.btn-text');
const btnLoading    = generateBtn.querySelector('.btn-loading');
const ingredientsEl = document.getElementById('ingredients');

const emptyState    = document.getElementById('emptyState');
const errorState    = document.getElementById('errorState');
const errorMsg      = document.getElementById('errorMsg');
const errorTitle    = document.getElementById('errorTitle');
const errorIcon     = document.getElementById('errorIcon');
const recipeCard    = document.getElementById('recipeCard');

const recipeName      = document.getElementById('recipeName');
const recipeDesc      = document.getElementById('recipeDescription');
const recipeMeta      = document.getElementById('recipeMeta');
const recipeCuisineTag = document.getElementById('recipeCuisineTag');
const ingredList    = document.getElementById('ingredientsList');
const instrList     = document.getElementById('instructionsList');
const tipsList      = document.getElementById('tipsList');
const nutritionText = document.getElementById('nutritionText');

const copyBtn       = document.getElementById('copyBtn');
const newRecipeBtn  = document.getElementById('newRecipeBtn');
const retryBtn      = document.getElementById('retryBtn');
const chips         = document.querySelectorAll('.chip');

// ── Quick-add chips ───────────────────────────────────────────────────────────
chips.forEach(chip => {
  chip.addEventListener('click', () => {
    const val     = chip.dataset.val;
    const current = ingredientsEl.value.trim();
    const items   = current ? current.split(',').map(s => s.trim()).filter(Boolean) : [];

    if (items.map(s => s.toLowerCase()).includes(val.toLowerCase())) {
      // Remove if already present
      const idx = items.findIndex(s => s.toLowerCase() === val.toLowerCase());
      items.splice(idx, 1);
      chip.classList.remove('active');
    } else {
      items.push(val);
      chip.classList.add('active');
    }
    ingredientsEl.value = items.join(', ');
  });
});

// ── Helpers ───────────────────────────────────────────────────────────────────
function setLoading(on) {
  generateBtn.disabled = on;
  btnText.classList.toggle('hidden', on);
  btnLoading.classList.toggle('hidden', !on);
}

function showState(state) {
  emptyState.classList.add('hidden');
  errorState.classList.add('hidden');
  recipeCard.classList.add('hidden');
  if (state === 'empty')  emptyState.classList.remove('hidden');
  if (state === 'error')  errorState.classList.remove('hidden');
  if (state === 'recipe') recipeCard.classList.remove('hidden');
}

function metaBadge(icon, label, value) {
  if (!value) return '';
  return `<span class="meta-badge">${icon} <strong>${label}:</strong>&nbsp;${value}</span>`;
}

function difficultyColor(diff) {
  const d = (diff || '').toLowerCase();
  if (d === 'easy')   return '#16a34a';
  if (d === 'medium') return '#d97706';
  if (d === 'hard')   return '#dc2626';
  return null;
}

// ── Render recipe ─────────────────────────────────────────────────────────────
function renderRecipe(recipe) {
  // Cuisine tag in header
  const selectedCuisine = document.getElementById('cuisine').value;
  const selectedMeal    = document.getElementById('meal_type').value;
  const tagParts = [];
  if (selectedCuisine && selectedCuisine !== 'Any') tagParts.push(selectedCuisine);
  if (selectedMeal    && selectedMeal    !== 'Any') tagParts.push(selectedMeal);
  recipeCuisineTag.textContent = tagParts.length ? '✦ ' + tagParts.join(' · ') : '✦ AI Generated';

  // Header text
  recipeName.textContent = recipe.name || 'Delicious Recipe';
  recipeDesc.textContent = recipe.description || '';

  // Meta badges
  const dColor    = difficultyColor(recipe.difficulty);
  const diffStyle = dColor ? `style="background:${dColor}33;border-color:${dColor}55"` : '';
  recipeMeta.innerHTML = [
    metaBadge('⏱️', 'Prep',       recipe.prep_time),
    metaBadge('🔥', 'Cook',       recipe.cook_time),
    metaBadge('🍽️', 'Serves',    recipe.servings),
    recipe.difficulty
      ? `<span class="meta-badge" ${diffStyle}>🎯&nbsp;<strong>Difficulty:</strong>&nbsp;${recipe.difficulty}</span>`
      : '',
  ].join('');

  // Ingredients
  ingredList.innerHTML = '';
  if (recipe.ingredients && recipe.ingredients.length) {
    recipe.ingredients.forEach(item => {
      const li = document.createElement('li');
      li.textContent = item;
      ingredList.appendChild(li);
    });
    document.getElementById('ingredientsSection').classList.remove('hidden');
  } else {
    document.getElementById('ingredientsSection').classList.add('hidden');
  }

  // Instructions
  instrList.innerHTML = '';
  if (recipe.instructions && recipe.instructions.length) {
    recipe.instructions.forEach(step => {
      const li = document.createElement('li');
      li.textContent = step;
      instrList.appendChild(li);
    });
    document.getElementById('instructionsSection').classList.remove('hidden');
  } else {
    // Fallback: show raw text as single step
    const li = document.createElement('li');
    li.textContent = recipe.raw || 'See full recipe above.';
    instrList.appendChild(li);
  }

  // Tips
  tipsList.innerHTML = '';
  if (recipe.tips && recipe.tips.length) {
    recipe.tips.forEach(tip => {
      const li = document.createElement('li');
      li.textContent = tip;
      tipsList.appendChild(li);
    });
    document.getElementById('tipsSection').classList.remove('hidden');
  } else {
    document.getElementById('tipsSection').classList.add('hidden');
  }

  // Nutrition
  if (recipe.nutrition) {
    nutritionText.textContent = recipe.nutrition;
    document.getElementById('nutritionSection').classList.remove('hidden');
  } else {
    document.getElementById('nutritionSection').classList.add('hidden');
  }

  showState('recipe');

  // Scroll into view on mobile
  if (window.innerWidth < 900) {
    recipeCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

// ── Form submit ───────────────────────────────────────────────────────────────
form.addEventListener('submit', async (e) => {
  e.preventDefault();

  const ingredients = ingredientsEl.value.trim();
  if (!ingredients) {
    ingredientsEl.focus();
    ingredientsEl.style.borderColor = 'var(--error)';
    setTimeout(() => ingredientsEl.style.borderColor = '', 1800);
    return;
  }

  setLoading(true);

  const payload = {
    ingredients,
    cuisine:   document.getElementById('cuisine').value,
    dietary:   document.getElementById('dietary').value,
    meal_type: document.getElementById('meal_type').value,
  };

  try {
    const res  = await fetch('/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();

    if (data.success && data.recipe) {
      renderRecipe(data.recipe);
    } else if (res.status === 429) {
      showRateLimitError(data.error);
    } else {
      showError('Something Went Wrong', '⚠️', data.error || 'An unexpected error occurred.');
    }
  } catch (err) {
    showError('Connection Error', '🌐', 'Network error — please check your connection and try again.');
  } finally {
    setLoading(false);
  }
});

// ── Show error helpers ────────────────────────────────────────────────────────
function showError(title, icon, message) {
  errorIcon.textContent  = icon;
  errorTitle.textContent = title;
  errorMsg.textContent   = message;
  retryBtn.textContent   = 'Try Again';
  retryBtn.disabled      = false;
  showState('error');
}

let _countdownTimer = null;
function showRateLimitError(message) {
  errorIcon.textContent  = '⏳';
  errorTitle.textContent = 'Service Busy';
  errorMsg.textContent   = message || 'The AI service is currently busy. Please wait a moment and try again.';
  showState('error');

  // Auto-countdown retry button: 8 → 0
  let secs = 8;
  retryBtn.disabled      = true;
  retryBtn.textContent   = `Retry in ${secs}s…`;

  if (_countdownTimer) clearInterval(_countdownTimer);
  _countdownTimer = setInterval(() => {
    secs--;
    if (secs <= 0) {
      clearInterval(_countdownTimer);
      retryBtn.disabled    = false;
      retryBtn.textContent = 'Try Again';
    } else {
      retryBtn.textContent = `Retry in ${secs}s…`;
    }
  }, 1000);
}

// ── Utility buttons ───────────────────────────────────────────────────────────
retryBtn.addEventListener('click', () => {
  if (_countdownTimer) clearInterval(_countdownTimer);
  showState('empty');
});

newRecipeBtn.addEventListener('click', () => {
  showState('empty');
  ingredientsEl.value = '';
  chips.forEach(c => c.classList.remove('active'));
  document.getElementById('cuisine').value   = 'Any';
  document.getElementById('dietary').value   = 'None';
  document.getElementById('meal_type').value = 'Any';
  ingredientsEl.focus();
});

copyBtn.addEventListener('click', async () => {
  const name  = recipeName.textContent;
  const desc  = recipeDesc.textContent;
  const ingr  = Array.from(ingredList.querySelectorAll('li')).map(l => `• ${l.textContent}`).join('\n');
  const steps = Array.from(instrList.querySelectorAll('li')).map((l, i) => `${i + 1}. ${l.textContent}`).join('\n');
  const tips  = Array.from(tipsList.querySelectorAll('li')).map(l => `• ${l.textContent}`).join('\n');
  const nutr  = nutritionText.textContent;

  const text = [
    `🍳 ${name}`,
    '',
    desc,
    '',
    '─── INGREDIENTS ───',
    ingr,
    '',
    '─── INSTRUCTIONS ───',
    steps,
    tips ? `\n─── TIPS ───\n${tips}` : '',
    nutr ? `\n─── NUTRITION ───\n${nutr}` : '',
  ].filter(l => l !== undefined).join('\n');

  try {
    await navigator.clipboard.writeText(text);
    copyBtn.textContent = '✅ Copied!';
    setTimeout(() => { copyBtn.textContent = '📋 Copy Recipe'; }, 2200);
  } catch {
    copyBtn.textContent = '❌ Failed';
    setTimeout(() => { copyBtn.textContent = '📋 Copy Recipe'; }, 2200);
  }
});

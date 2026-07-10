import os
import time
from flask import Flask, render_template, request, jsonify
from ibm_watsonx_ai import Credentials
from ibm_watsonx_ai.foundation_models import ModelInference
from ibm_watsonx_ai.metanames import GenTextParamsMetaNames as GenParams

# ── IBM watsonx.ai Configuration ─────────────────────────────────────────────
IBM_API_KEY    = os.getenv("IBM_API_KEY",    "i0M595CW0Pj2LvqztlcEVQzmINtuwagqgtkUCjhxf6W2")
IBM_PROJECT_ID = os.getenv("IBM_PROJECT_ID", "24fac176-887b-4739-865e-3c20155184cb")
IBM_ENDPOINT   = os.getenv("IBM_ENDPOINT",   "https://us-south.ml.cloud.ibm.com")

# Ordered list of models to try. First available/non-rate-limited model wins.
MODEL_FALLBACK_LIST = [
    os.getenv("LLM_MODEL", "meta-llama/llama-3-3-70b-instruct"),
    "meta-llama/llama-3-1-8b",
    "ibm/granite-4-h-small",
]

app = Flask(__name__)
app.secret_key = os.getenv("FLASK_SECRET_KEY", "recipe-generator-secret-2024")


def _make_model(model_id: str) -> ModelInference:
    """Create a ModelInference instance for the given model_id."""
    credentials = Credentials(url=IBM_ENDPOINT, api_key=IBM_API_KEY)
    params = {
        GenParams.MAX_NEW_TOKENS:    1024,
        GenParams.TEMPERATURE:        0.7,
        GenParams.TOP_P:              0.9,
        GenParams.TOP_K:               50,
        GenParams.REPETITION_PENALTY: 1.1,
    }
    return ModelInference(
        model_id=model_id,
        credentials=credentials,
        project_id=IBM_PROJECT_ID,
        params=params,
    )


def _friendly_error(exc: Exception) -> tuple:
    """Return a (user_message, http_status) tuple from a watsonx exception."""
    msg = str(exc)
    if "consumption_limit_reached" in msg or "429" in msg:
        return (
            "The AI service is currently busy (rate limit reached). "
            "Please wait a few seconds and try again.",
            429,
        )
    if "model_not_supported" in msg or "not supported" in msg.lower():
        return ("The selected AI model is unavailable. Please try again shortly.", 503)
    if "401" in msg or "403" in msg or "authentication" in msg.lower():
        return ("Authentication error — please check your IBM API key.", 401)
    if "timeout" in msg.lower() or "timed out" in msg.lower():
        return ("The request timed out. Please try again.", 504)
    # Generic fallback — hide raw IBM JSON from the user
    return ("Recipe generation failed. Please try again in a moment.", 500)


def chat_with_fallback(messages: list) -> str:
    """
    Try each model in MODEL_FALLBACK_LIST in order.
    On 429 (rate limit), wait 2 s then try the next model.
    Returns the raw LLM text on success, raises on total failure.
    """
    last_exc = None
    for model_id in MODEL_FALLBACK_LIST:
        try:
            model    = _make_model(model_id)
            response = model.chat(messages=messages)
            return response["choices"][0]["message"]["content"]
        except Exception as exc:
            last_exc = exc
            err_str  = str(exc)
            # Only retry on rate-limit; propagate other errors immediately
            if "consumption_limit_reached" in err_str or "429" in err_str:
                time.sleep(2)
                continue
            raise
    raise last_exc


def build_messages(ingredients: list, cuisine: str, dietary: str, meal_type: str) -> list:
    """Build the chat messages list for the Granite model."""
    ingredients_str = ", ".join(ingredients)

    filters = []
    if cuisine   and cuisine   != "Any":  filters.append(f"Cuisine type: {cuisine}")
    if dietary   and dietary   != "None": filters.append(f"Dietary preference: {dietary}")
    if meal_type and meal_type != "Any":  filters.append(f"Meal type: {meal_type}")
    filter_text = "\n".join(filters) if filters else "No specific filters."

    user_content = f"""Create a complete recipe using these available ingredients: {ingredients_str}

{filter_text}

Respond ONLY in this exact format:
**Recipe Name:** [Name of the dish]

**Description:** [A brief, appetising 2-3 sentence description]

**Prep Time:** [e.g., 15 minutes]
**Cook Time:** [e.g., 30 minutes]
**Servings:** [e.g., 4 servings]
**Difficulty:** [Easy / Medium / Hard]

**Ingredients:**
- [ingredient 1 with quantity]
- [ingredient 2 with quantity]

**Instructions:**
1. [Step 1]
2. [Step 2]

**Chef's Tips:**
- [Tip 1]
- [Tip 2]

**Nutritional Highlights:** [Brief nutritional information]"""

    return [
        {
            "role": "system",
            "content": (
                "You are a professional chef and recipe expert. "
                "Generate detailed, delicious recipes based on provided ingredients and preferences. "
                "Always follow the exact output format requested."
            ),
        },
        {"role": "user", "content": user_content},
    ]


def format_recipe(raw_text: str) -> dict:
    """Parse raw LLM output into a structured dict for the frontend."""
    recipe = {
        "name": "", "description": "", "prep_time": "",
        "cook_time": "", "servings": "", "difficulty": "",
        "ingredients": [], "instructions": [], "tips": [],
        "nutrition": "", "raw": raw_text.strip(),
    }
    current_section = None

    for line in raw_text.strip().split("\n"):
        line  = line.strip()
        if not line:
            continue
        lower = line.lower()

        if lower.startswith("**recipe name:**") or lower.startswith("recipe name:"):
            recipe["name"] = line.split(":", 1)[-1].replace("**", "").strip()
        elif lower.startswith("**description:**") or lower.startswith("description:"):
            recipe["description"] = line.split(":", 1)[-1].replace("**", "").strip()
            current_section = "description"
        elif lower.startswith("**prep time:**") or lower.startswith("prep time:"):
            recipe["prep_time"] = line.split(":", 1)[-1].replace("**", "").strip()
            current_section = None
        elif lower.startswith("**cook time:**") or lower.startswith("cook time:"):
            recipe["cook_time"] = line.split(":", 1)[-1].replace("**", "").strip()
            current_section = None
        elif lower.startswith("**servings:**") or lower.startswith("servings:"):
            recipe["servings"] = line.split(":", 1)[-1].replace("**", "").strip()
            current_section = None
        elif lower.startswith("**difficulty:**") or lower.startswith("difficulty:"):
            recipe["difficulty"] = line.split(":", 1)[-1].replace("**", "").strip()
            current_section = None
        elif "**ingredients:**" in lower or lower == "ingredients:":
            current_section = "ingredients"
        elif "**instructions:**" in lower or lower == "instructions:":
            current_section = "instructions"
        elif "**chef" in lower or lower.startswith("chef"):
            current_section = "tips"
        elif "**nutritional" in lower or lower.startswith("nutritional"):
            current_section = "nutrition"
            tail = line.split(":", 1)[-1].replace("**", "").strip()
            if tail:
                recipe["nutrition"] = tail
        elif current_section == "description" and line and not line.startswith("**"):
            recipe["description"] += " " + line
        elif current_section == "ingredients" and (line.startswith("-") or line.startswith("•")):
            item = line.lstrip("-•").strip()
            if item:
                recipe["ingredients"].append(item)
        elif current_section == "instructions" and line and line[0].isdigit():
            step = line.split(".", 1)[-1].strip() if "." in line[:3] else line
            if step:
                recipe["instructions"].append(step)
        elif current_section == "tips" and (line.startswith("-") or line.startswith("•")):
            tip = line.lstrip("-•").strip()
            if tip:
                recipe["tips"].append(tip)
        elif current_section == "nutrition" and not recipe["nutrition"]:
            recipe["nutrition"] = line.replace("**", "").strip()

    return recipe


# ── Routes ────────────────────────────────────────────────────────────────────

@app.route("/")
def index():
    return render_template("index.html")


@app.route("/generate", methods=["POST"])
def generate_recipe():
    data = request.get_json(force=True)

    ingredients_raw = data.get("ingredients", "")
    cuisine   = data.get("cuisine",   "Any")
    dietary   = data.get("dietary",   "None")
    meal_type = data.get("meal_type", "Any")

    ingredients = [i.strip() for i in ingredients_raw.split(",") if i.strip()]

    if not ingredients:
        return jsonify({"error": "Please provide at least one ingredient."}), 400
    if len(ingredients) > 20:
        return jsonify({"error": "Please provide at most 20 ingredients."}), 400

    try:
        messages = build_messages(ingredients, cuisine, dietary, meal_type)
        raw_text = chat_with_fallback(messages)
        recipe   = format_recipe(raw_text)
        return jsonify({"success": True, "recipe": recipe})
    except Exception as exc:
        user_msg, status = _friendly_error(exc)
        return jsonify({"error": user_msg}), status


@app.route("/health")
def health():
    return jsonify({"status": "ok", "models": MODEL_FALLBACK_LIST})


if __name__ == "__main__":
    app.run(debug=True, port=5000)

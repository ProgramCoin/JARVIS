# Tool schemas handed to the LLM (OpenAI function-calling format, which
# llama.cpp's server understands for Qwen3) and the dispatch table that
# executes them. See app/llm.py for the tool-calling loop that uses this.

import json
import logging
from typing import Any, Awaitable, Callable

from app.tools.currency import convert_currency
from app.tools.dictionary import define_word
from app.tools.movies import movie_info
from app.tools.sports import sports_score
from app.tools.ultron_research import search_research
from app.tools import personal
from app.tools.weather import get_weather
from app.tools.wikipedia import wikipedia_summary


logger = logging.getLogger(__name__)


TOOL_SCHEMAS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "get_weather",
            "description": (
                "Get the current weather conditions and today's forecast "
                "for a real-world place."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "location": {
                        "type": "string",
                        "description": (
                            "A place name, e.g. 'Austin, Texas' or 'London'."
                        ),
                    },
                },
                "required": ["location"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "wikipedia_summary",
            "description": (
                "Look up a short factual summary of a person, place, "
                "thing, or event on Wikipedia."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "topic": {
                        "type": "string",
                        "description": "The subject to look up, as a Wikipedia page title would read.",
                    },
                },
                "required": ["topic"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "define_word",
            "description": "Look up the dictionary definition of an English word.",
            "parameters": {
                "type": "object",
                "properties": {
                    "word": {
                        "type": "string",
                        "description": "The word to define.",
                    },
                },
                "required": ["word"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "convert_currency",
            "description": "Convert an amount from one currency to another using live exchange rates.",
            "parameters": {
                "type": "object",
                "properties": {
                    "amount": {
                        "type": "number",
                        "description": "The amount to convert.",
                    },
                    "from_currency": {
                        "type": "string",
                        "description": "The source currency's 3-letter code, e.g. 'USD'.",
                    },
                    "to_currency": {
                        "type": "string",
                        "description": "The target currency's 3-letter code, e.g. 'EUR'.",
                    },
                },
                "required": ["amount", "from_currency", "to_currency"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "movie_info",
            "description": "Look up a movie or TV show's rating, plot, cast, and other details.",
            "parameters": {
                "type": "object",
                "properties": {
                    "title": {
                        "type": "string",
                        "description": "The movie or show title.",
                    },
                },
                "required": ["title"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "sports_score",
            "description": "Get a sports team's most recent result and next scheduled match.",
            "parameters": {
                "type": "object",
                "properties": {
                    "team": {
                        "type": "string",
                        "description": "The team name, e.g. 'Arsenal' or 'Dallas Cowboys'.",
                    },
                },
                "required": ["team"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "search_research",
            "description": (
                "Search the user's own Ultron research — in-depth, sourced "
                "research profiles they built on specific subjects. Use it "
                "when the user mentions their research, asks 'based on my "
                "research', or asks about a subject they have researched."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "question": {
                        "type": "string",
                        "description": "The question to answer from the research.",
                    },
                    "topic": {
                        "type": "string",
                        "description": (
                            "The research subject, if the user named one, "
                            "e.g. 'GR86 performance'."
                        ),
                    },
                },
                "required": ["question"],
            },
        },
    },
]




def _tool(name: str, description: str, properties: dict, required: list[str]) -> dict:
    return {
        "type": "function",
        "function": {
            "name": name,
            "description": description,
            "parameters": {"type": "object", "properties": properties, "required": required},
        },
    }


_TEXT = {"type": "string"}

TOOL_SCHEMAS += [
    _tool("remember_fact", "Save a lasting fact about the user when they ask you to remember something (e.g. 'remember I drive a GR86').",
          {"fact": {**_TEXT, "description": "The fact, phrased in third person, e.g. 'The user drives a GR86'."}}, ["fact"]),
    _tool("forget_fact", "Delete a remembered fact when the user asks you to forget it.",
          {"about": {**_TEXT, "description": "Words describing the fact to forget."}}, ["about"]),
    _tool("set_reminder", "Set a reminder or timer, or schedule a daily briefing. Use minutes_from_now for 'in 20 minutes', or time (24-hour HH:MM, user's local time) for 'at 8am'.",
          {
              "text": {**_TEXT, "description": "What to remind the user about."},
              "minutes_from_now": {"type": "number", "description": "Delay in minutes, for timers and 'in X minutes'."},
              "time": {**_TEXT, "description": "Time of day as HH:MM (24-hour), e.g. '08:00'."},
              "repeat": {"type": "string", "enum": ["none", "daily", "weekdays"]},
              "kind": {"type": "string", "enum": ["reminder", "briefing"], "description": "'briefing' to deliver the morning briefing at that time instead of a plain reminder."},
          }, ["text"]),
    _tool("list_reminders", "List the user's upcoming reminders and timers.", {}, []),
    _tool("cancel_reminder", "Cancel a reminder or timer.",
          {"about": {**_TEXT, "description": "Words from the reminder to cancel."}}, ["about"]),
    _tool("calculate", "Evaluate a math expression exactly. Always use this for arithmetic instead of doing it yourself.",
          {"expression": {**_TEXT, "description": "e.g. '(250*1.15)/3' or 'sqrt(2)*pi'."}}, ["expression"]),
    _tool("convert_units", "Convert between units: length, mass, volume, speed, area, temperature, data, time, pressure (psi/bar/kPa), power (hp/kW) and torque (lb-ft/Nm).",
          {"value": {"type": "number"}, "from_unit": _TEXT, "to_unit": _TEXT}, ["value", "from_unit", "to_unit"]),
    _tool("time_in", "Get the current local time somewhere in the world.",
          {"place": {**_TEXT, "description": "A city or country, e.g. 'Tokyo'."}}, ["place"]),
    _tool("distance_between", "Distance and driving time between two places. 'home' means the user's saved home.",
          {"origin": _TEXT, "destination": _TEXT}, ["origin", "destination"]),
    _tool("play_on_spotify", "Play a song, artist, album or playlist on Spotify by name.",
          {"query": {**_TEXT, "description": "What to search for, e.g. 'Back in Black AC/DC'."},
           "kind": {"type": "string", "enum": ["track", "artist", "album", "playlist"]}}, ["query"]),
    _tool("save_current_song", "Save the song playing on Spotify to the user's Liked Songs.", {}, []),
    _tool("spotify_now_playing", "What's playing on Spotify right now.", {}, []),
    _tool("open_on_pc", "Open a web link or an allowed app on the user's PC (e.g. 'https://youtube.com', 'spotify', 'notepad', 'calculator').",
          {"target": {**_TEXT, "description": "A URL starting with http(s):// or an app name."}}, ["target"]),
    _tool("whats_on_screen", "Which window is active on the user's PC and which apps are open (titles only — you cannot see the screen itself).", {}, []),
]


_HANDLERS: dict[str, Callable[[dict[str, Any]], Awaitable[dict]]] = {
    "remember_fact": lambda args: personal.remember_fact(args["fact"]),
    "forget_fact": lambda args: personal.forget_fact(args["about"]),
    "set_reminder": lambda args: personal.set_reminder(
        args.get("text", "Reminder"),
        args.get("minutes_from_now"),
        args.get("time"),
        args.get("repeat", "none"),
        args.get("kind", "reminder"),
    ),
    "list_reminders": lambda args: personal.list_reminders(),
    "cancel_reminder": lambda args: personal.cancel_reminder(args["about"]),
    "calculate": lambda args: personal.calculate(args["expression"]),
    "convert_units": lambda args: personal.convert_units(
        args["value"], args["from_unit"], args["to_unit"],
    ),
    "time_in": lambda args: personal.time_in(args["place"]),
    "distance_between": lambda args: personal.distance_between(
        args["origin"], args["destination"],
    ),
    "play_on_spotify": lambda args: personal.play_on_spotify(
        args["query"], args.get("kind", "track"),
    ),
    "save_current_song": lambda args: personal.save_current_song(),
    "spotify_now_playing": lambda args: personal.spotify_now_playing(),
    "open_on_pc": lambda args: personal.open_on_pc(args["target"]),
    "whats_on_screen": lambda args: personal.whats_on_screen(),
    "search_research": lambda args: search_research(
        args["question"],
        args.get("topic"),
    ),
    "get_weather": lambda args: get_weather(args["location"]),
    "wikipedia_summary": lambda args: wikipedia_summary(args["topic"]),
    "define_word": lambda args: define_word(args["word"]),
    "convert_currency": lambda args: convert_currency(
        args["amount"],
        args["from_currency"],
        args["to_currency"],
    ),
    "movie_info": lambda args: movie_info(args["title"]),
    "sports_score": lambda args: sports_score(args["team"]),
}


# Executes a tool call by name and returns its result as a JSON string —
# the shape a "tool" role message's content needs to be. Never raises:
# any failure (unknown tool, bad arguments, upstream API error) comes
# back as {"error": "..."} so the model can relay it in plain language
# instead of the turn failing outright.
async def call_tool(name: str, arguments_json: str) -> str:
    handler = _HANDLERS.get(name)

    if handler is None:
        return json.dumps({"error": f"Unknown tool '{name}'."})

    try:
        arguments = json.loads(arguments_json) if arguments_json else {}
    except json.JSONDecodeError:
        return json.dumps({"error": "Malformed tool arguments."})

    try:
        result = await handler(arguments)
    except KeyError as error:
        return json.dumps({"error": f"Missing required argument: {error}"})
    except Exception as error:
        logger.error("Tool '%s' failed: %s", name, error)
        return json.dumps({"error": f"The {name} tool failed: {error}"})

    return json.dumps(result)

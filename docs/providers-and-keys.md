# AI providers and multiple keys

You can save several keys for one service, and keys for several services. Scold uses the next one when a key is used up or refused, so you do not have to change models by hand.

## The first key

When Scold opens for the first time it asks for your name, then for a key. It recognises the service from the key, tests it with one very short request and saves it only if the service accepts it. If the service is busy or you are offline, the key is saved and Scold says it could not be tested yet. Choose **Use OpenRouter** to set that up in Settings.

A free Gemini key is the easiest start, because its models can read pictures. Tasks in your apps need that.

## A model on this PC

Choose **Use a model on this PC** in the first window, or **Settings > AI > Local model > Find models on this PC**. Scold asks Ollama and LM Studio on this computer which models they have, and recommends one that can read pictures and fits in memory. Nothing needs to be typed, and no address outside this PC is contacted. Without a model, it names the one to download.

A text-only model works for chat, files and browser tasks, but not for tasks in your apps. Local models are usually slower and less accurate than the online ones.

## When a connection fails

**Test my keys** and **Check my setup** say what is wrong and what to do: a refused key, a used-up limit, no credit, a model that no longer exists, no internet, a proxy that blocks the connection, or a local server that is not running.

## Add more keys

1. Open **Settings**, then **AI**.
2. Paste one key into **Add an API key**, or several at once separated by spaces, commas or new lines.
3. Check the list under the field. It shows the service and the last four characters of each key. **Remove** deletes one.
4. Press **Test my keys** to try every key saved for the selected service. Each test sends one very short request.
5. Press **Save settings**.

Keys that start with `gsk_`, `AIza`, `sk-ant-`, `sk-or-` or `sk-proj-` go to the right service even when another one is selected. Other keys go to the service you selected. With **OpenAI-compatible** selected, every key stays there, because a custom server can use any format. A service can hold up to ten keys, and the newest is used first.

## What Scold does when a request fails

| Problem | What happens next |
| --- | --- |
| The key reached its limit (HTTP 429) | The same model is tried with your next key. The used-up key rests for as long as the service asks, up to an hour. |
| The key was refused (401, 402 or 403) | That key is left out for ten minutes and the next one is used. |
| The model is busy, slow or offline | The model rests for 45 seconds. Other keys are not tried on it, because they would meet the same problem. |
| Every key for the model is used up | With automatic switching on, Scold moves to that service's other models, then to your other services. |

Several keys for one service always take turns. Moving to a different model or service happens only while **Switch models and providers automatically** is on. Adding a key for a second service ticks that box for you. You can clear it before saving.

Voice follows the same rule: Groq and Gemini speech recognition move to the next saved key when one is used up or refused.

## Limits to know about

- **Keys from the same account usually share one limit.** Groq counts limits per organization and Gemini counts them per project, so a second key from the same place adds nothing. Check the service's terms before you use several accounts.
- With automatic switching on, your requests, screenshots and voice can go to any service you saved a key for, and paid services can bill you.
- Two models can answer differently. Scold never joins the text of two models in one reply.
- OpenAI Live voice uses your first OpenAI key only.

## How keys are stored

Each service has one file in Scold's user-data folder, encrypted with Windows secure storage. Settings shows only the start and the last four characters of a key. Keys saved by earlier versions keep working. If you save several keys and later install a version older than 0.4.3, that version cannot read them, so paste one again there.

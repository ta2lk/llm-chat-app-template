/**
 * LLM Chat App Frontend
 *
 * Handles the chat UI interactions and communication with the backend API.
 */

// DOM elements
const chatMessages = document.getElementById("chat-messages");
const userInput = document.getElementById("user-input");
const sendButton = document.getElementById("send-button");
const typingIndicator = document.getElementById("typing-indicator");

// Chat state
let chatHistory = [
	{
		role: "assistant",
		content:
			"Hello! I'm an LLM chat app powered by Cloudflare Workers AI. How can I help you today?",
	},
];
let isProcessing = false;
let ta2lkSessionToken = null;

function beginAccessLogin() {
	const authStartUrl = window.TA2LK_CONFIG?.authStartUrl;
	if (!authStartUrl) {
		addMessageToChat("assistant", "إعداد تسجيل الدخول غير مكتمل. تحقق من public/config.js.");
		return;
	}
	const state = crypto.randomUUID().replace(/-/g, "");
	sessionStorage.setItem("ta2lk_access_state", state);
	const loginUrl = new URL(authStartUrl);
	loginUrl.searchParams.set("state", state);
	window.location.assign(loginUrl.toString());
}

function initializeAccessSession() {
	const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ""));
	const token = fragment.get("access_token");
	if (token) {
		const returnedState = fragment.get("state");
		const expectedState = sessionStorage.getItem("ta2lk_access_state");
		sessionStorage.removeItem("ta2lk_access_state");
		history.replaceState(null, "", window.location.pathname + window.location.search);
		if (!expectedState || returnedState !== expectedState) {
			addMessageToChat("assistant", "فشل التحقق من جلسة الدخول. أعد المحاولة.");
			return;
		}
		ta2lkSessionToken = token;
		return;
	}
	beginAccessLogin();
}

// Auto-resize textarea as user types
userInput.addEventListener("input", function () {
	this.style.height = "auto";
	this.style.height = this.scrollHeight + "px";
});

// Send message on Enter (without Shift)
userInput.addEventListener("keydown", function (e) {
	if (e.key === "Enter" && !e.shiftKey) {
		e.preventDefault();
		sendMessage();
	}
});

// Send button click handler
sendButton.addEventListener("click", sendMessage);

/**
 * Sends a message to the chat API and processes the response
 */
async function sendMessage() {
	if (!ta2lkSessionToken) {
		beginAccessLogin();
		return;
	}
	const message = userInput.value.trim();

	// Don't send empty messages
	if (message === "" || isProcessing) return;

	// Disable input while processing
	isProcessing = true;
	userInput.disabled = true;
	sendButton.disabled = true;

	// Add user message to chat
	addMessageToChat("user", message);

	// Clear input
	userInput.value = "";
	userInput.style.height = "auto";

	// Show typing indicator
	typingIndicator.classList.add("visible");

	// Add message to history
	chatHistory.push({ role: "user", content: message });

	try {
		// Create new assistant response element
		const assistantMessageEl = document.createElement("div");
		assistantMessageEl.className = "message assistant-message";
		const assistantParagraph = document.createElement("p");
		assistantMessageEl.appendChild(assistantParagraph);
		chatMessages.appendChild(assistantMessageEl);
		const assistantTextEl = assistantParagraph;

		// Scroll to bottom
		chatMessages.scrollTop = chatMessages.scrollHeight;

		// Send request to API
		const response = await fetch("/api/chat", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"Authorization": `Bearer ${ta2lkSessionToken}`,
			},
			body: JSON.stringify({
				messages: chatHistory,
			}),
		});

		// Surface actionable API errors instead of hiding them behind a generic message.
		if (!response.ok) {
			let apiError = "";
			try {
				const payload = await response.json();
				apiError = typeof payload.error === "string" ? payload.error : "";
			} catch {
				// The response may not contain JSON.
			}
			if (response.status === 401) {
				ta2lkSessionToken = null;
				beginAccessLogin();
				throw new Error("انتهت جلسة الدخول؛ جارٍ إعادة التحقق عبر Cloudflare Access.");
			}
			if (response.status === 503) {
				throw new Error(apiError || "الخادم غير مكتمل الإعداد: تحقق من ربط قاعدة البيانات وإعدادات الخدمة.");
			}
			throw new Error(apiError || `تعذر تنفيذ الطلب (HTTP ${response.status}).`);
		}
		if (!response.body) {
			throw new Error("Response body is null");
		}

		// Process streaming response
		const reader = response.body.getReader();
		const decoder = new TextDecoder();
		let responseText = "";
		let buffer = "";
		const flushAssistantText = () => {
			assistantTextEl.textContent = responseText;
			chatMessages.scrollTop = chatMessages.scrollHeight;
		};

		let sawDone = false;
		while (true) {
			const { done, value } = await reader.read();

			if (done) {
				// Process any remaining complete events in buffer
				const parsed = consumeSseEvents(buffer + "\n\n");
				for (const data of parsed.events) {
					if (data === "[DONE]") {
						break;
					}
					try {
						const jsonData = JSON.parse(data);
						// Handle both Workers AI format (response) and OpenAI format (choices[0].delta.content)
						let content = "";
						if (
							typeof jsonData.response === "string" &&
							jsonData.response.length > 0
						) {
							content = jsonData.response;
						} else if (jsonData.choices?.[0]?.delta?.content) {
							content = jsonData.choices[0].delta.content;
						}
						if (content) {
							responseText += content;
							flushAssistantText();
						}
					} catch (e) {
						console.error("Error parsing SSE data as JSON:", e, data);
					}
				}
				break;
			}

			// Decode chunk
			buffer += decoder.decode(value, { stream: true });
			const parsed = consumeSseEvents(buffer);
			buffer = parsed.buffer;
			for (const data of parsed.events) {
				if (data === "[DONE]") {
					sawDone = true;
					buffer = "";
					break;
				}
				try {
					const jsonData = JSON.parse(data);
					// Handle both Workers AI format (response) and OpenAI format (choices[0].delta.content)
					let content = "";
					if (
						typeof jsonData.response === "string" &&
						jsonData.response.length > 0
					) {
						content = jsonData.response;
					} else if (jsonData.choices?.[0]?.delta?.content) {
						content = jsonData.choices[0].delta.content;
					}
					if (content) {
						responseText += content;
						flushAssistantText();
					}
				} catch (e) {
					console.error("Error parsing SSE data as JSON:", e, data);
				}
			}
			if (sawDone) {
				break;
			}
		}

		// Add completed response to chat history
		if (responseText.length > 0) {
			chatHistory.push({ role: "assistant", content: responseText });
		}
	} catch (error) {
		console.error("Error:", error);
		addMessageToChat(
			"assistant",
			error instanceof Error ? error.message : "حدث خطأ غير متوقع أثناء معالجة الطلب.",
		);
	} finally {
		// Hide typing indicator
		typingIndicator.classList.remove("visible");

		// Re-enable input
		isProcessing = false;
		userInput.disabled = false;
		sendButton.disabled = false;
		userInput.focus();
	}
}

/**
 * Helper function to add message to chat
 */
function addMessageToChat(role, content) {
	const messageEl = document.createElement("div");
	messageEl.className = `message ${role}-message`;
	const paragraph = document.createElement("p");
	paragraph.textContent = String(content);
	messageEl.appendChild(paragraph);
	chatMessages.appendChild(messageEl);

	// Scroll to bottom
	chatMessages.scrollTop = chatMessages.scrollHeight;
}

function consumeSseEvents(buffer) {
	let normalized = buffer.replace(/\r/g, "");
	const events = [];
	let eventEndIndex;
	while ((eventEndIndex = normalized.indexOf("\n\n")) !== -1) {
		const rawEvent = normalized.slice(0, eventEndIndex);
		normalized = normalized.slice(eventEndIndex + 2);

		const lines = rawEvent.split("\n");
		const dataLines = [];
		for (const line of lines) {
			if (line.startsWith("data:")) {
				dataLines.push(line.slice("data:".length).trimStart());
			}
		}
		if (dataLines.length === 0) continue;
		events.push(dataLines.join("\n"));
	}
	return { events, buffer: normalized };
}


// Authenticate through Cloudflare Access before enabling the Render-hosted interface.
initializeAccessSession();

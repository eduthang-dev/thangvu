const express = require('express');
const axios = require('axios');
const { Anthropic } = require('@anthropic-ai/sdk');
const { execSync } = require('child_process');
require('dotenv').config();

const app = express();
app.use(express.json());

const claude = new Anthropic({
  apiKey: process.env.CLAUDE_API_KEY
});

// Webhook endpoint to receive Lark events
app.post('/webhook', async (req, res) => {
  try {
    console.log('Received webhook:', JSON.stringify(req.body, null, 2));

    const { header, event } = req.body;

    // Handle challenge verification
    if (header.event_type === 'url_verification') {
      console.log('URL verification');
      return res.json({ challenge: req.body.challenge });
    }

    // Handle message receive events
    if (header.event_type === 'im.message.message_receive_v1') {
      const message = event.message;
      const msgId = message.message_id;
      const msgType = message.message_type;

      if (msgType !== 'text') {
        console.log('Skipping non-text message');
        return res.json({ code: 0 });
      }

      let userText = '';
      try {
        const content = JSON.parse(message.content);
        userText = content.text;
      } catch {
        userText = message.content;
      }

      console.log(`Message: ${userText} (ID: ${msgId})`);

      // Generate reply with Claude
      const reply = await generateReply(userText);
      console.log(`Generated reply: ${reply}`);

      // Send reply via lark-cli
      try {
        const cmd = `lark-cli.cmd im +messages-reply --as bot --message-id ${msgId} --text "${reply}"`;
        console.log(`Executing: ${cmd}`);
        execSync(cmd, { encoding: 'utf-8' });
        console.log('Reply sent successfully');
      } catch (err) {
        console.error('Failed to send reply:', err.message);
      }

      return res.json({ code: 0 });
    }

    res.json({ code: 0 });
  } catch (err) {
    console.error('Webhook error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Generate reply using Claude
async function generateReply(userMessage) {
  try {
    const message = await claude.messages.create({
      model: 'claude-3-5-sonnet-20241022',
      max_tokens: 1024,
      system: `You are a helpful Lark bot assistant. Answer user questions in Vietnamese. Keep replies short and friendly (1-2 sentences max).`,
      messages: [
        {
          role: 'user',
          content: userMessage
        }
      ]
    });

    const reply = message.content[0].text;
    // Escape quotes for shell
    return reply.replace(/"/g, '\\"');
  } catch (err) {
    console.error('Claude API error:', err);
    return 'Xin lỗi, tôi không thể xử lý yêu cầu của bạn lúc này.';
  }
}

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🤖 Lark Webhook Bot listening on port ${PORT}`);
  console.log(`Webhook URL: http://localhost:${PORT}/webhook`);
});

import { Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Settings, settingsApi } from '../../api/settings.ts';

export function SettingsForm() {
  const [form, setForm] = useState<Settings>({
    base_url: '',
    api_key: '',
    model: '',
    vision_model: '',
    temperature: '0.7',
    system_prompt: '',
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    settingsApi.get().then((res) => setForm(res.data));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await settingsApi.update(form);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  const Field = ({
    label,
    name,
    type = 'text',
    placeholder,
  }: {
    label: string;
    name: keyof Settings;
    type?: string;
    placeholder?: string;
  }) => (
    <div>
      <label className="block text-sm font-medium text-gray-300 mb-1">{label}</label>
      <input
        type={type}
        value={form[name]}
        onChange={(e) => setForm((f) => ({ ...f, [name]: e.target.value }))}
        placeholder={placeholder}
        className="w-full bg-gray-800 text-gray-100 rounded-lg px-4 py-2.5 text-sm outline-none focus:ring-1 focus:ring-indigo-500"
      />
    </div>
  );

  const providers = [
    { label: 'OpenAI', url: 'https://api.openai.com/v1' },
    { label: 'OpenRouter', url: 'https://openrouter.ai/api/v1' },
    { label: 'DeepSeek', url: 'https://api.deepseek.com/v1' },
    { label: 'Groq', url: 'https://api.groq.com/openai/v1' },
    { label: 'Together', url: 'https://api.together.xyz/v1' },
    { label: 'Ollama (local)', url: 'http://localhost:11434/v1' },
  ];

  return (
    <div className="space-y-5">
      <h2 className="text-lg font-semibold text-white">LLM Settings</h2>

      <div>
        <label className="block text-sm font-medium text-gray-300 mb-2">Provider Presets</label>
        <div className="flex flex-wrap gap-2">
          {providers.map((p) => (
            <button
              key={p.url}
              onClick={() => setForm((f) => ({ ...f, base_url: p.url }))}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                form.base_url === p.url
                  ? 'bg-indigo-600 text-white'
                  : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <Field label="Base URL" name="base_url" placeholder="https://api.openai.com/v1" />
      <Field label="API Key" name="api_key" type="password" placeholder="sk-..." />
      <Field label="Model" name="model" placeholder="gpt-4o-mini" />

      <div>
        <label className="block text-sm font-medium text-gray-300 mb-1">
          Vision Model
          <span className="ml-2 text-xs text-gray-500 font-normal">
            Optional — used to analyze images before passing text to the main model
          </span>
        </label>
        <input
          type="text"
          value={form.vision_model}
          onChange={(e) => setForm((f) => ({ ...f, vision_model: e.target.value }))}
          placeholder="gpt-4o  (leave empty to send images directly to main model)"
          className="w-full bg-gray-800 text-gray-100 rounded-lg px-4 py-2.5 text-sm outline-none focus:ring-1 focus:ring-indigo-500"
        />
        <p className="mt-1 text-xs text-gray-600">
          When set: images → vision model → text description → main model reasoning
        </p>
      </div>

      <Field label="Temperature" name="temperature" placeholder="0.7" />

      <div>
        <label className="block text-sm font-medium text-gray-300 mb-1">System Prompt</label>
        <textarea
          value={form.system_prompt}
          onChange={(e) => setForm((f) => ({ ...f, system_prompt: e.target.value }))}
          rows={5}
          className="w-full bg-gray-800 text-gray-100 rounded-lg px-4 py-2.5 text-sm outline-none focus:ring-1 focus:ring-indigo-500 resize-none"
        />
      </div>

      <button
        onClick={handleSave}
        disabled={saving}
        className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg text-sm font-medium transition-colors"
      >
        <Save className="w-4 h-4" />
        {saved ? 'Saved!' : saving ? 'Saving...' : 'Save Settings'}
      </button>
    </div>
  );
}

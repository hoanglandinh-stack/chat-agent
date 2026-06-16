import { Upload, Trash2, ToggleLeft, ToggleRight, Download } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Skill, skillsApi } from '../../api/skills.ts';

export function SkillsManager() {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const load = async () => {
    const res = await skillsApi.list();
    setSkills(res.data);
  };

  useEffect(() => { load(); }, []);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      await skillsApi.upload(file);
      await load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Upload failed';
      setError(msg);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const toggle = async (skill: Skill) => {
    if (skill.enabled) {
      await skillsApi.disable(skill.id);
    } else {
      await skillsApi.enable(skill.id);
    }
    await load();
  };

  const remove = async (id: string) => {
    if (!confirm('Delete this skill?')) return;
    await skillsApi.delete(id);
    await load();
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-white">Skills</h2>
        <label className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm cursor-pointer transition-colors">
          <Upload className="w-4 h-4" />
          {uploading ? 'Uploading...' : 'Upload ZIP'}
          <input ref={fileRef} type="file" accept=".zip" className="hidden" onChange={handleUpload} disabled={uploading} />
        </label>
      </div>
      {error && <p className="text-red-400 text-sm mb-3">{error}</p>}
      <div className="space-y-2">
        {skills.length === 0 && (
          <p className="text-gray-500 text-sm">No skills installed yet.</p>
        )}
        {skills.map((skill) => (
          <div key={skill.id} className="flex items-center justify-between bg-gray-800 rounded-xl px-4 py-3">
            <div>
              <div className="flex items-center gap-2">
                <p className="text-white font-medium">{skill.name}</p>
                {skill.output_format && (
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-700/30 border border-emerald-600/40 text-emerald-300 text-[10px] font-medium"
                    title={`Xuất file: ${skill.output_filename ?? 'ket-qua'}.${skill.output_format}`}
                  >
                    <Download className="w-3 h-3" />
                    .{skill.output_format}
                  </span>
                )}
              </div>
              <p className="text-gray-400 text-xs">{skill.description} · v{skill.version}</p>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => toggle(skill)}
                className={`transition-colors ${skill.enabled ? 'text-green-400 hover:text-green-300' : 'text-gray-500 hover:text-gray-300'}`}
                title={skill.enabled ? 'Disable' : 'Enable'}
              >
                {skill.enabled ? <ToggleRight className="w-6 h-6" /> : <ToggleLeft className="w-6 h-6" />}
              </button>
              <button
                onClick={() => remove(skill.id)}
                className="text-gray-500 hover:text-red-400 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

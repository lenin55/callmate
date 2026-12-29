import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TemplateEditor } from '../components/TemplateEditor';
import { validateTemplate } from '../lib/templates';
import { taTemplate } from './fixtures';

const base = { disclosure: "Hi, I'm {assistant}, {user} AI assistant from Callmate.", recordingNotice: 'This call may be recorded.', translation: null };

describe('Template validation', () => {
  it('accepts the default English template', () => {
    expect(validateTemplate(base)).toEqual({});
  });
  it('rejects a disclosure without the word AI', () => {
    expect(validateTemplate({ ...base, disclosure: "Hi, I'm {assistant}, {user} assistant from Callmate." }).disclosure).toMatch(/AI/);
  });
  it('does not count AI inside another word', () => {
    expect(validateTemplate({ ...base, disclosure: "Hi, I'm {assistant}, {user} AIDE from Callmate." }).disclosure).toMatch(/AI/);
  });
  it('rejects a disclosure without {user}', () => {
    expect(validateTemplate({ ...base, disclosure: "Hi, I'm {assistant}, an AI assistant from Callmate." }).disclosure).toMatch(/\{user\}/);
  });
  it('enforces the server length limits', () => {
    expect(validateTemplate({ ...base, recordingNotice: 'Rec' }).recordingNotice).toBeDefined();
  });
});

describe('TemplateEditor', () => {
  it('renders the live preview for the sample user in Tamil script', () => {
    render(<TemplateEditor template={taTemplate} onSave={vi.fn()} onCancel={vi.fn()} />);
    const preview = screen.getByTestId('tpl-preview');
    expect(preview).toHaveTextContent('வணக்கம்ங்க, நான் லெனினோட AI அசிஸ்டன்ட், Callmate-ல இருந்து பேசுறேன். இந்த கால் ரெக்கார்ட் ஆகலாம்ங்க.');
    expect(preview).toHaveAttribute('lang', 'ta');
    expect(preview).toHaveClass('script-ta');
    expect(screen.getByText("Hello, I'm Lenin's AI assistant, calling from Callmate. This call may be recorded.")).toBeInTheDocument();
    expect(screen.getByText(/Always said first/)).toBeInTheDocument();
  });

  it('updates the preview as the admin types', async () => {
    render(<TemplateEditor template={taTemplate} onSave={vi.fn()} onCancel={vi.fn()} />);
    const notice = screen.getByLabelText('Recording notice');
    await userEvent.clear(notice);
    await userEvent.type(notice, 'அழைப்பு பதிவாகும்.');
    expect(screen.getByTestId('tpl-preview')).toHaveTextContent(/அழைப்பு பதிவாகும்\.$/);
  });

  it('blocks saving a disclosure that drops AI or {user}', async () => {
    const onSave = vi.fn();
    render(<TemplateEditor template={taTemplate} onSave={onSave} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Disclosure/), { target: { value: 'வணக்கம், நான் உதவியாளர், Callmate-இலிருந்து பேசுகிறேன்.' } });
    expect(screen.getByText('Disclosure must include {user} and the word “AI”')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save new version' })).toBeDisabled();
    fireEvent.submit(screen.getByRole('form'));
    expect(onSave).not.toHaveBeenCalled();
  });

  it('saves a valid edit', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<TemplateEditor template={taTemplate} onSave={onSave} onCancel={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Save new version' }));
    expect(onSave).toHaveBeenCalledWith({ disclosure: taTemplate.disclosure, recordingNotice: taTemplate.recordingNotice, translation: taTemplate.translation });
  });
});

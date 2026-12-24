// @vitest-environment jsdom
/** Three kit pieces from the 22 Dec renders: a box to tick beside a name, the box that takes a file, and the line that says something was done. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DoneLine, FileDrop, TickRow } from '@/components/ScreenKitForms';

afterEach(cleanup);

const file = (name: string) => new File(['a,b'], name, { type: 'text/csv' });

describe('TickRow', () => {
  it('is a checkbox named by the row and its lines, that a tap anywhere on the row ticks', () => {
    const onChange = vi.fn();
    render(<ul><TickRow name="NVDA" second="20 shares at $120.20" third="Bought 4 Mar" checked={false} onChange={onChange} /></ul>);
    const box = screen.getByRole('checkbox', { name: /NVDA.*20 shares at \$120\.20/ }) as HTMLInputElement;
    expect(box.checked).toBe(false);
    fireEvent.click(screen.getByText('Bought 4 Mar'));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('shows its tick only when on, and unticks on a second tap', () => {
    const onChange = vi.fn();
    const { container, rerender } = render(<ul><TickRow name="NVDA" checked onChange={onChange} /></ul>);
    expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(true);
    expect(container.querySelector('svg')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(onChange).toHaveBeenCalledWith(false);
    rerender(<ul><TickRow name="NVDA" checked={false} onChange={onChange} /></ul>);
    expect(container.querySelector('svg')).toBeNull();
  });

  it('cannot be ticked while it is off limits', () => {
    render(<ul><TickRow name="NVDA" checked={false} disabled onChange={() => undefined} /></ul>);
    expect((screen.getByRole('checkbox') as HTMLInputElement).disabled).toBe(true);
  });
});

describe('FileDrop', () => {
  it('hands over the files chosen from the picker, and lets the same file be chosen again', () => {
    const onFiles = vi.fn();
    render(<FileDrop title="Choose a file or drop it here" hint="CSV, up to 1 MB" accept=".csv" multiple onFiles={onFiles} />);
    const input = screen.getByLabelText('Choose a file or drop it here') as HTMLInputElement;
    expect(input.type).toBe('file');
    expect(input.accept).toBe('.csv');
    expect(screen.getByText('CSV, up to 1 MB')).toBeTruthy();
    fireEvent.change(input, { target: { files: [file('a.csv'), file('b.csv')] } });
    expect(onFiles).toHaveBeenCalledTimes(1);
    expect((onFiles.mock.calls[0]![0] as File[]).map((f) => f.name)).toEqual(['a.csv', 'b.csv']);
    expect(input.value).toBe('');
  });

  it('reads a file dropped on it the same way, and takes one file unless it is told it may take several', () => {
    const onFiles = vi.fn();
    const { container } = render(<FileDrop title="Choose a file" onFiles={onFiles} />);
    const box = container.querySelector('label')!;
    fireEvent.dragOver(box);
    fireEvent.drop(box, { dataTransfer: { files: [file('a.csv'), file('b.csv')] } });
    expect((onFiles.mock.calls[0]![0] as File[]).map((f) => f.name)).toEqual(['a.csv']);
  });

  it('shows a file is held over it, and stops when the file leaves', () => {
    const { container } = render(<FileDrop title="Choose a file" onFiles={() => undefined} />);
    const box = container.querySelector('label')!;
    expect(box.getAttribute('data-over')).toBeNull();
    fireEvent.dragOver(box);
    expect(box.getAttribute('data-over')).toBe('true');
    fireEvent.dragLeave(box);
    expect(box.getAttribute('data-over')).toBeNull();
    fireEvent.dragOver(box);
    fireEvent.drop(box, { dataTransfer: { files: [file('a.csv')] } });
    expect(box.getAttribute('data-over')).toBeNull();
  });

  it('is not shown as held over while it is off limits', () => {
    const { container } = render(<FileDrop title="Choose a file" disabled onFiles={() => undefined} />);
    const box = container.querySelector('label')!;
    fireEvent.dragOver(box);
    expect(box.getAttribute('data-over')).toBeNull();
  });

  it('reads its hint aloud after its name, and describes nothing when there is no hint', () => {
    const { rerender } = render(<FileDrop title="Choose a file" hint="CSV, up to 1 MB" onFiles={() => undefined} />);
    const input = screen.getByLabelText('Choose a file');
    const described = input.getAttribute('aria-describedby');
    expect(described).toBeTruthy();
    expect(document.getElementById(described!)?.textContent).toBe('CSV, up to 1 MB');
    rerender(<FileDrop title="Choose a file" onFiles={() => undefined} />);
    expect(screen.getByLabelText('Choose a file').getAttribute('aria-describedby')).toBeNull();
  });

  it('hands over a dropped file of another kind too, so the caller is the one to check it', () => {
    const onFiles = vi.fn();
    const { container } = render(<FileDrop title="Choose a file" accept=".csv" onFiles={onFiles} />);
    fireEvent.drop(container.querySelector('label')!, { dataTransfer: { files: [new File(['%PDF'], 'note.pdf', { type: 'application/pdf' })] } });
    expect((onFiles.mock.calls[0]![0] as File[]).map((f) => f.name)).toEqual(['note.pdf']);
  });

  it('takes nothing while it is off limits, and says nothing for an empty choice', () => {
    const onFiles = vi.fn();
    const { container, rerender } = render(<FileDrop title="Choose a file" disabled onFiles={onFiles} />);
    expect((screen.getByLabelText('Choose a file') as HTMLInputElement).disabled).toBe(true);
    fireEvent.drop(container.querySelector('label')!, { dataTransfer: { files: [file('a.csv')] } });
    expect(onFiles).not.toHaveBeenCalled();
    rerender(<FileDrop title="Choose a file" onFiles={onFiles} />);
    fireEvent.change(screen.getByLabelText('Choose a file'), { target: { files: [] } });
    expect(onFiles).not.toHaveBeenCalled();
  });
});

describe('DoneLine', () => {
  it('says what was done aloud, with Undo at its end', () => {
    const onClick = vi.fn();
    render(<DoneLine undo={{ onClick, ariaLabel: 'Undo the NVDA alert' }}>Alert set for NVDA at $170</DoneLine>);
    expect(screen.getByRole('status').textContent).toContain('Alert set for NVDA at $170');
    fireEvent.click(screen.getByRole('button', { name: 'Undo the NVDA alert' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('has no Undo once nothing can be undone, and goes quiet after it has been', () => {
    const { rerender } = render(<DoneLine>Saved</DoneLine>);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('status').getAttribute('data-quiet')).toBeNull();
    rerender(<DoneLine quiet>Removed</DoneLine>);
    expect(screen.getByRole('status').textContent).toContain('Removed');
    expect(screen.getByRole('status').getAttribute('data-quiet')).toBe('true');
  });

  it('names its action in the caller\'s word when Undo is not the word', () => {
    render(<DoneLine undo={{ label: 'Put it back', onClick: () => undefined }}>Removed NVDA</DoneLine>);
    expect(screen.getByRole('button', { name: 'Put it back' })).toBeTruthy();
  });
});

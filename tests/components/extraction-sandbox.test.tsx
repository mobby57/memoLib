import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ExtractionSandbox } from '@/components/demo/ExtractionSandbox';

describe('sandbox d’extraction fictive', () => {
  it('affiche les sources, signale les ambiguïtés et ne transmet rien', () => {
    const fetchSpy = vi.spyOn(global, 'fetch');
    const requestSpy = vi.spyOn(XMLHttpRequest.prototype, 'open');
    const storageSpy = vi.spyOn(Storage.prototype, 'setItem');
    render(<ExtractionSandbox />);

    expect(screen.getByText(/aucune IA ni OCR/i)).toBeInTheDocument();
    expect(screen.getByText(/Extrait source : Nom : Personne Alpha/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Simuler une relecture' }));
    expect(screen.getByRole('status')).toHaveTextContent('rien n’a été validé');

    fireEvent.click(screen.getByRole('button', { name: 'Date ambiguë' }));
    expect(screen.getByText('Format ambigu — à vérifier')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getByText(/Aucune échéance juridique/)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(requestSpy).not.toHaveBeenCalled();
    expect(storageSpy).not.toHaveBeenCalled();
  });
});

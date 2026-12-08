/**
 * src/components/editor/CodeEditor.tsx
 *
 * Code editor component powered by Monaco Editor.
 *
 * Components:
 * - Monaco Editor instance: Integrated with TypeScript support.
 */
"use client";

import { useEffect, useRef, useState } from 'react';
import Editor, { type BeforeMount, type Monaco, type OnChange, type OnMount } from '@monaco-editor/react';
import { ChevronRight, FileCode2 } from 'lucide-react';
import { FileItem } from "@/types/fileViewer";

interface CodeEditorProps {
  file: FileItem | null;
  allFiles?: FileItem[];
  onContentChange?: (path: string, content: string) => void;
  theme?: "light" | "dark";
}

function flattenFiles(items: FileItem[]): Array<{ path: string; content: string }> {
  const result: Array<{ path: string; content: string }> = [];
  for (const item of items) {
    if (item.type === 'file' && typeof item.content === 'string') {
      result.push({ path: item.path, content: item.content });
    }
    if (item.children) {
      result.push(...flattenFiles(item.children));
    }
  }
  return result;
}

function getLanguageFromPath(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase();
  const map: Record<string, string> = {
    ts: 'typescript',
    tsx: 'typescript',
    js: 'javascript',
    jsx: 'javascript',
    json: 'json',
    css: 'css',
    html: 'html',
    md: 'markdown',
    yaml: 'yaml',
    yml: 'yaml',
    xml: 'xml',
    svg: 'xml',
    sh: 'shell',
    bash: 'shell',
  };
  return map[ext || ''] || 'plaintext';
}

export function CodeEditor({ file, allFiles = [], onContentChange, theme = "light" }: CodeEditorProps) {
  const monacoRef = useRef<Monaco | null>(null);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [isCompact, setIsCompact] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setIsCompact(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  // Sync all project files into Monaco's TypeScript/JavaScript language service for cross-file IntelliSense
  useEffect(() => {
    const monaco = monacoRef.current;
    if (!monaco || !allFiles.length) return;

    const libs = flattenFiles(allFiles)
      .filter((f) => /\.(tsx?|jsx?|d\.ts|json)$/i.test(f.path))
      .map((f) => ({
        content: f.content,
        filePath: `file:///${f.path.replace(/^\/+/, '')}`,
      }));

    monaco.languages.typescript.typescriptDefaults.setExtraLibs(libs);
    monaco.languages.typescript.javascriptDefaults.setExtraLibs(libs);
  }, [allFiles]);

  if (!file) {
    return (
      <div className="h-full flex items-center justify-center text-text-tertiary">
        <div className="text-center">
          <p className="text-lg mb-1 font-semibold text-text-secondary">No file selected</p>
          <p className="text-sm">Select a file from the explorer to view its contents</p>
        </div>
      </div>
    );
  }

  const handleEditorBeforeMount: BeforeMount = (monaco) => {
    monacoRef.current = monaco;
    const compilerOptions = {
      target: monaco.languages.typescript.ScriptTarget.Latest,
      allowNonTsExtensions: true,
      moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
      module: monaco.languages.typescript.ModuleKind.ESNext,
      noEmit: true,
      esModuleInterop: true,
      jsx: monaco.languages.typescript.JsxEmit.ReactJSX,
      reactNamespace: 'React',
      allowJs: true,
      checkJs: false,
      typeRoots: ['node_modules/@types'],
    };
    monaco.languages.typescript.typescriptDefaults.setCompilerOptions(compilerOptions);
    monaco.languages.typescript.javascriptDefaults.setCompilerOptions(compilerOptions);
    monaco.languages.typescript.typescriptDefaults.setEagerModelSync(true);
    monaco.languages.typescript.javascriptDefaults.setEagerModelSync(true);

    monaco.languages.typescript.typescriptDefaults.setDiagnosticsOptions({
      noSemanticValidation: false,
      noSyntaxValidation: false,
      diagnosticCodesToIgnore: [2875, 2307, 2792],
    });
    monaco.languages.typescript.javascriptDefaults.setDiagnosticsOptions({
      noSemanticValidation: false,
      noSyntaxValidation: false,
      diagnosticCodesToIgnore: [2875, 2307, 2792],
    });

    monaco.editor.defineTheme('thunder-light', {
      base: 'vs',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '7A7A86', fontStyle: 'italic' },
        { token: 'keyword', foreground: '2F49C6', fontStyle: 'bold' },
        { token: 'string', foreground: '15803D' },
        { token: 'number', foreground: 'B45309' },
        { token: 'regexp', foreground: 'DC2626' },
        { token: 'type', foreground: '6D28D9' },
        { token: 'class', foreground: '6D28D9' },
        { token: 'function', foreground: '1D2340' },
        { token: 'variable', foreground: '1D2340' },
      ],
      colors: {
        'editor.background': '#FFFDF8',
        'editor.foreground': '#1D2340',
        'editorLineNumber.foreground': '#9CA3AF',
        'editorLineNumber.activeForeground': '#1D2340',
        'editor.lineHighlightBackground': '#F6F3EA',
        'editor.lineHighlightBorder': '#ECE7DA',
        'editorCursor.foreground': '#2F49C6',
        'editor.selectionBackground': 'rgba(242, 227, 0, 0.35)',
        'editor.inactiveSelectionBackground': 'rgba(242, 227, 0, 0.16)',
        'editorWidget.background': '#FAF8F2',
        'editorWidget.border': '#E2DDD0',
      },
    });

    monaco.editor.defineTheme('thunder-dark', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '71717A', fontStyle: 'italic' },
        { token: 'keyword', foreground: 'C084FC', fontStyle: 'bold' },
        { token: 'string', foreground: '4ADE80' },
        { token: 'number', foreground: 'F59E0B' },
        { token: 'regexp', foreground: 'EF4444' },
        { token: 'type', foreground: '60A5FA' },
        { token: 'class', foreground: '60A5FA' },
        { token: 'function', foreground: 'FACC15' },
        { token: 'variable', foreground: 'F4F4F6' },
      ],
      colors: {
        'editor.background': '#141416',
        'editor.foreground': '#F4F4F6',
        'editorLineNumber.foreground': '#52525B',
        'editorLineNumber.activeForeground': '#F4F4F6',
        'editor.lineHighlightBackground': '#1B1B1E',
        'editor.lineHighlightBorder': '#26262B',
        'editorCursor.foreground': '#F7E831',
        'editor.selectionBackground': 'rgba(247, 232, 49, 0.22)',
        'editor.inactiveSelectionBackground': 'rgba(247, 232, 49, 0.1)',
        'editorWidget.background': '#1B1B1E',
        'editorWidget.border': '#323238',
      }
    });
  };

  const handleEditorDidMount: OnMount = (editor, monaco) => {
    monacoRef.current = monaco;
    editor.onDidChangeCursorPosition((e: { position: { lineNumber: number; column: number } }) => {
      setCursorPos({ line: e.position.lineNumber, col: e.position.column });
    });
  };

  const handleChange: OnChange = (val) => {
    onContentChange?.(file.path, val || '');
  };

  const language = getLanguageFromPath(file.path);
  const pathSegments = file.path.replace(/^\/+/, '').split('/');

  return (
    <div className="h-full flex flex-col bg-st-paper">
      {/* VS Code-style Breadcrumb Bar */}
      <div className="h-8 px-3 bg-st-sheet border-b border-st-line flex items-center justify-between text-[11px] font-mono text-st-ink-soft shrink-0">
        <div className="flex items-center gap-1 min-w-0 overflow-hidden">
          <FileCode2 className="w-3.5 h-3.5 text-st-volt shrink-0 mr-1" />
          {pathSegments.map((seg, idx) => (
            <span key={`${seg}-${idx}`} className="flex items-center gap-1 min-w-0">
              {idx > 0 && <ChevronRight className="w-3 h-3 text-st-ink-faint shrink-0" />}
              <span className={idx === pathSegments.length - 1 ? "text-st-ink font-medium truncate" : "truncate"}>
                {seg}
              </span>
            </span>
          ))}
        </div>
        <span className="hidden sm:inline text-[10px] uppercase tracking-wider text-st-ink-faint shrink-0 ml-2">
          IntelliSense
        </span>
      </div>

      <div className="flex-1 min-h-0">
        <Editor
          height="100%"
          language={language}
          theme={theme === 'dark' ? 'thunder-dark' : 'thunder-light'}
          value={file.content || ''}
          path={`file:///${file.path.replace(/^\/+/, '')}`}
          beforeMount={handleEditorBeforeMount}
          onMount={handleEditorDidMount}
          onChange={handleChange}
          options={{
            minimap: { enabled: !isCompact, scale: 1 },
            fontSize: 13,
            fontFamily: 'var(--font-mono), "Fira Code", monospace',
            fontLigatures: true,
            wordWrap: 'on',
            scrollBeyondLastLine: false,
            padding: { top: 12, bottom: 12 },
            lineNumbersMinChars: isCompact ? 2 : 3,
            folding: true,
            automaticLayout: true,
            quickSuggestions: { other: true, comments: false, strings: true },
            suggestOnTriggerCharacters: true,
            parameterHints: { enabled: true },
            bracketPairColorization: { enabled: true },
            guides: { bracketPairs: true, indentation: true },
            smoothScrolling: true,
            cursorBlinking: 'smooth',
            formatOnPaste: true,
            tabSize: 2,
          }}
        />
      </div>

      {/* VS Code-style Status Bar */}
      <div className="h-6 px-3 bg-st-sheet border-t border-st-line flex items-center justify-between text-[10px] font-mono text-st-ink-faint shrink-0">
        <span>Ln {cursorPos.line}, Col {cursorPos.col}</span>
        <div className="flex items-center gap-3">
          <span className="hidden sm:inline">Spaces: 2</span>
          <span className="hidden sm:inline">UTF-8</span>
          <span className="uppercase text-st-ink-soft">{language}</span>
        </div>
      </div>
    </div>
  );
}
export default CodeEditor;
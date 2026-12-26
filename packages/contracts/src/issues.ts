/** Issue shape from PACKAGE_SPEC section 17. */
export interface Issue {
  code: string;
  severity: 'error' | 'warning';
  file: string;
  /** JSON Pointer, or empty. */
  pointer: string;
  message: string;
}

export const MAX_ISSUES = 200;

export class IssueList {
  readonly items: Issue[] = [];
  error(code: string, file: string, pointer: string, message: string): void {
    this.items.push({ code, severity: 'error', file, pointer, message });
  }
  warn(code: string, file: string, pointer: string, message: string): void {
    this.items.push({ code, severity: 'warning', file, pointer, message });
  }
  get hasErrors(): boolean {
    return this.items.some((i) => i.severity === 'error');
  }
  /** Sorted by file, pointer and code; each severity capped. */
  sorted(severity: Issue['severity']): Issue[] {
    const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
    return this.items
      .filter((i) => i.severity === severity)
      .sort((a, b) => order(a.file, b.file) || order(a.pointer, b.pointer) || order(a.code, b.code))
      .slice(0, MAX_ISSUES);
  }
}

/** Print a result: JSON for agents, the human summary otherwise. */
export function emit(result: unknown, human: string, json: boolean): void {
  console.log(json ? JSON.stringify(result, null, 2) : human);
}

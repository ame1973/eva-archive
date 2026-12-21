type JumpHandler = (view: string, searchIdx: number) => Promise<Element | null>;

export let ensureListCard: JumpHandler | null = null;

export function registerListJump(disposers: (() => void)[], handler: JumpHandler): void {
  ensureListCard = handler;
  disposers.push(() => {
    if (ensureListCard === handler) ensureListCard = null;
  });
}

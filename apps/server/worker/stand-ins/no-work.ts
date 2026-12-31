export const WORK = new Proxy(
  {},
  {
    get() {
      throw new Error('Pictures are worked on in the second Worker, which is missing here');
    },
  },
);

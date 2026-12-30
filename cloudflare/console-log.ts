const ERROR = 50;
const WARNING = 40;

export const consoleLog = {
  write(line: string) {
    const { level, msg, time, pid, hostname, ...rest } = JSON.parse(line);
    const entry = { message: msg, ...rest };

    if (level >= ERROR) {
      console.error(entry);
    } else if (level >= WARNING) {
      console.warn(entry);
    } else {
      console.log(entry);
    }
  },
};

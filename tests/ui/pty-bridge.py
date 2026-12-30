"""Conecta un shell real con stdin/stdout: pty-bridge.py <filas> <columnas> <programa> [args...]"""
import fcntl
import os
import pty
import select
import struct
import sys
import termios

rows, cols, *command = sys.argv[1:]
pid, master = pty.fork()
if pid == 0:
    fcntl.ioctl(0, termios.TIOCSWINSZ, struct.pack('HHHH', int(rows), int(cols), 0, 0))
    os.execvp(command[0], command)



def copy():
    while True:
        ready, _, _ = select.select([master, 0], [], [])
        for source, target in ((master, 1), (0, master)):
            if source in ready:
                data = os.read(source, 65536)
                if not data:
                    return
                os.write(target, data)


try:
    copy()
except OSError:  # el shell terminó
    pass
# Cerrar el PTY y esperar: al salir, el shell todavía guarda su historial.
os.close(master)
os.waitpid(pid, 0)

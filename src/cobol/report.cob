      *> ===============================================================
      *>  report.cob  ·  COBOL (GnuCOBOL, free format)
      *>  Every serious production needs a mainframe report.
      *>  Reads stats.dat (KEY + value records) and prints the
      *>  production report that rolls in the end credits.
      *>
      *>  usage: report < stats.dat > report.txt
      *> ===============================================================
       IDENTIFICATION DIVISION.
       PROGRAM-ID. PINKHIAO-REPORT.

       ENVIRONMENT DIVISION.
       INPUT-OUTPUT SECTION.
       FILE-CONTROL.
           SELECT STATS-FILE ASSIGN TO KEYBOARD
               ORGANIZATION IS LINE SEQUENTIAL.

       DATA DIVISION.
       FILE SECTION.
       FD  STATS-FILE.
       01  STATS-RECORD.
           05 STAT-KEY            PIC X(10).
           05 STAT-VALUE          PIC 9(9).

       WORKING-STORAGE SECTION.
       01  WS-EOF                 PIC X VALUE "N".
       01  WS-FRAMES              PIC 9(9) VALUE 0.
       01  WS-FPS                 PIC 9(9) VALUE 0.
       01  WS-SECONDS             PIC 9(9) VALUE 0.
       01  WS-LANGS               PIC 9(9) VALUE 0.
       01  WS-LOC                 PIC 9(9) VALUE 0.
       01  WS-NOTES               PIC 9(9) VALUE 0.
       01  WS-CUES                PIC 9(9) VALUE 0.
       01  WS-PARTS               PIC 9(9) VALUE 0.
       01  WS-SEGS                PIC 9(9) VALUE 0.
       01  WS-WORDS               PIC 9(9) VALUE 0.
       01  WS-BUGS-FOUND          PIC 9(9) VALUE 1.
       01  WS-BUGS-FIXED          PIC 9(9) VALUE 0.
       01  WS-FEATURES            PIC 9(9) VALUE 0.
       01  WS-ASSETS              PIC 9(9) VALUE 0.
       01  WS-OUT                 PIC ZZZ,ZZZ,ZZ9.
       01  WS-LABEL               PIC X(34).
       01  WS-RULE                PIC X(50) VALUE ALL "=".
       01  WS-THIN                PIC X(50) VALUE ALL "-".

       PROCEDURE DIVISION.
       MAIN-PARAGRAPH.
           OPEN INPUT STATS-FILE
           PERFORM UNTIL WS-EOF = "Y"
               READ STATS-FILE
                   AT END MOVE "Y" TO WS-EOF
                   NOT AT END PERFORM STORE-STAT
               END-READ
           END-PERFORM
           CLOSE STATS-FILE

      *>   It's not a bug, it's a feature: every bug found becomes one.
           MOVE WS-BUGS-FOUND TO WS-FEATURES
           COMPUTE WS-ASSETS = WS-NOTES + WS-CUES + WS-PARTS
                             + WS-SEGS + WS-WORDS

           DISPLAY WS-RULE
           DISPLAY " PIN KHIAO STUDIO  -  PRODUCTION REPORT"
           DISPLAY " EPISODE 001  :  HELLO, WORLD!"
           DISPLAY WS-RULE
           MOVE "FRAMES RENDERED ................" TO WS-LABEL
           MOVE WS-FRAMES TO WS-OUT  PERFORM PRINT-LINE
           MOVE "FRAME RATE (FPS) ..............." TO WS-LABEL
           MOVE WS-FPS TO WS-OUT     PERFORM PRINT-LINE
           MOVE "RUNNING TIME (SECONDS) ........." TO WS-LABEL
           MOVE WS-SECONDS TO WS-OUT PERFORM PRINT-LINE
           MOVE "LANGUAGES USED ................." TO WS-LABEL
           MOVE WS-LANGS TO WS-OUT   PERFORM PRINT-LINE
           MOVE "LINES OF CODE .................." TO WS-LABEL
           MOVE WS-LOC TO WS-OUT     PERFORM PRINT-LINE
           MOVE "GENERATED ASSETS ..............." TO WS-LABEL
           MOVE WS-ASSETS TO WS-OUT  PERFORM PRINT-LINE
           DISPLAY WS-THIN
           MOVE "BUGS FOUND ....................." TO WS-LABEL
           MOVE WS-BUGS-FOUND TO WS-OUT PERFORM PRINT-LINE
           MOVE "BUGS FIXED ....................." TO WS-LABEL
           MOVE WS-BUGS-FIXED TO WS-OUT PERFORM PRINT-LINE
           MOVE "FEATURES ADDED ................." TO WS-LABEL
           MOVE WS-FEATURES TO WS-OUT   PERFORM PRINT-LINE
           DISPLAY WS-RULE
           DISPLAY " STATUS: IT'S NOT A BUG. IT'S A FEATURE."
           DISPLAY WS-RULE
           STOP RUN.

       STORE-STAT.
           EVALUATE FUNCTION TRIM(STAT-KEY)
               WHEN "FRAMES"  MOVE STAT-VALUE TO WS-FRAMES
               WHEN "FPS"     MOVE STAT-VALUE TO WS-FPS
               WHEN "SECONDS" MOVE STAT-VALUE TO WS-SECONDS
               WHEN "LANGS"   MOVE STAT-VALUE TO WS-LANGS
               WHEN "LOC"     MOVE STAT-VALUE TO WS-LOC
               WHEN "NOTES"   MOVE STAT-VALUE TO WS-NOTES
               WHEN "CUES"    MOVE STAT-VALUE TO WS-CUES
               WHEN "PARTS"   MOVE STAT-VALUE TO WS-PARTS
               WHEN "SEGS"    MOVE STAT-VALUE TO WS-SEGS
               WHEN "WORDS"   MOVE STAT-VALUE TO WS-WORDS
               WHEN OTHER     CONTINUE
           END-EVALUATE.

       PRINT-LINE.
           DISPLAY " " WS-LABEL " " WS-OUT.

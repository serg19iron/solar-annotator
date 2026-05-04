import sys
from PyQt6.QtWidgets import QApplication
from solar_annotator.app_logic import MainWindowLogic

def main():
    app = QApplication(sys.argv)
    window = MainWindowLogic()
    window.show()
    sys.exit(app.exec())

if __name__ == "__main__":
    main()

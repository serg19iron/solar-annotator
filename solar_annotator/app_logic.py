import os
import json
from PyQt6 import uic
from PyQt6.QtWidgets import (
    QMainWindow, QGraphicsScene, QButtonGroup, QMessageBox, QFileDialog, QPushButton
)
from PyQt6.QtGui import QColor, QPixmap, QImage, QPainter, QTextCharFormat, QBrush
from PyQt6.QtCore import Qt, QTimer, QDate

from solar_annotator.canvas import CanvasView

try:
    import numpy as np
    from astropy.io import fits
    from astropy.wcs import WCS
    import matplotlib.pyplot as plt
    HAS_FITS = True
except ImportError:
    HAS_FITS = False

# Example available dates
AVAILABLE_DATES = [
    QDate(2023, 10, 1),
    QDate(2023, 10, 2),
    QDate(2023, 10, 5),
    QDate(2023, 10, 10),
]

class MainWindowLogic(QMainWindow):
    def __init__(self):
        super().__init__()
        
        # Load the UI file
        ui_path = os.path.join(os.path.dirname(__file__), "ui", "main.ui")
        uic.loadUi(ui_path, self)
        
        self.current_theme = "dark"
        self.current_image_path = ""
        self.current_date = None
        self.frames = []  # Paths to frames for the current date
        self.current_frame_index = 0
        self.is_playing = False
        
        # Setup Calendar
        self._highlight_available_dates()
        self.calendarWidget.clicked.connect(self.on_date_selected)
        self.btn_help.clicked.connect(self.show_tutorial)
        
        # Setup Canvas
        self.scene = QGraphicsScene()
        self.canvas = CanvasView(self.scene)
        self.canvas.mouse_coords_changed.connect(self.update_coords)
        self.canvas_container.addWidget(self.canvas)
        
        # Setup Timeline
        self.play_timer = QTimer(self)
        self.play_timer.setInterval(500)
        self.play_timer.timeout.connect(self.next_frame)
        self.btn_play.clicked.connect(self.toggle_play)
        self.slider_time.valueChanged.connect(self.on_frame_slider_changed)
        
        # Navigation tools
        self.btn_back.clicked.connect(self.go_to_calendar)
        self.btn_theme.clicked.connect(self.toggle_theme)
        self.btn_tut.clicked.connect(self.show_tutorial)
        
        self.btn_prev_date.clicked.connect(self.go_prev_date)
        self.btn_next_date.clicked.connect(self.go_next_date)
        
        # Mode Group
        self.mode_group = QButtonGroup(self)
        self.mode_group.addButton(self.btn_draw, 0)
        self.mode_group.addButton(self.btn_pan, 1)
        self.mode_group.buttonClicked.connect(self.change_mode)
        
        # Brushes
        self.brush_buttons = []
        self._add_brush("Активная область", "active", QColor(0, 255, 0))
        self._add_brush("Корональная дыра", "hole", QColor(138, 43, 226))
        self._add_brush("Волокно", "filament", QColor(0, 255, 255))
        self._add_brush("Протуберанец", "prominence", QColor(255, 0, 255))
        self._add_brush("Выброс масс (КВМ)", "cme", QColor(50, 205, 50))
        self._add_brush("Дефект", "defect", QColor(0, 0, 255))
        self._add_brush("Одиночный радиоканал", "radio", QColor(255, 140, 0))
        
        if self.brush_buttons:
            self._on_brush_clicked(self.brush_buttons[0])

        # Actions
        self.btn_undo.clicked.connect(lambda: self.canvas.undo())
        self.btn_clear.clicked.connect(lambda: self.canvas.clear_all())
        
        self.slider_border.valueChanged.connect(self.on_border_change)
        self.slider_alpha.valueChanged.connect(self.on_alpha_change)
        
        # Export
        self.btn_upload.clicked.connect(self.upload_to_server)
        self.btn_export_json.clicked.connect(self.export_annotations)
        self.apply_theme()

    def _highlight_available_dates(self):
        # Create a format with a specific background color
        fmt = QTextCharFormat()
        fmt.setBackground(QColor(50, 205, 50, 100))
        fmt.setFontWeight(700)
        
        for date in AVAILABLE_DATES:
            self.calendarWidget.setDateTextFormat(date, fmt)

    def on_date_selected(self, date):
        self.current_date = date
        self.lbl_current_date.setText(date.toString("dd.MM.yyyy"))
        
        has_data =  date in AVAILABLE_DATES
        
        # In a real app we load frames for the date
        if has_data:
            self.frames = ["demo_path_1", "demo_path_2"] # simulated frames
        else:
            self.frames = []
            
        if not self.frames:
            QMessageBox.information(self, "Нет данных", "Нет доступных снимков на эту дату.")
            return

        # Prepare UI for frames
        self.slider_time.setMinimum(0)
        self.slider_time.setMaximum(len(self.frames) - 1)
        self.current_frame_index = 0
        self.slider_time.setValue(0)
        
        # Show editor
        self.stack.setCurrentIndex(1)
        self.load_frame(self.current_frame_index)

    def go_to_calendar(self):
        self.is_playing = False
        self.play_timer.stop()
        self.btn_play.setText("▶")
        self.stack.setCurrentIndex(0)

    def go_prev_date(self):
        if not self.current_date: return
        dates = sorted(AVAILABLE_DATES)
        idx = -1
        for i, d in enumerate(dates):
            if d >= self.current_date:
                idx = i
                break
        if idx > 0:
            self.on_date_selected(dates[idx - 1])
        else:
            QMessageBox.information(self, "Крайняя дата", "Это самая ранняя дата с данными.")

    def go_next_date(self):
        if not self.current_date: return
        dates = sorted(AVAILABLE_DATES)
        idx = -1
        for i, d in enumerate(dates):
            if d <= self.current_date:
                idx = i
        if idx >= 0 and idx < len(dates) - 1:
            self.on_date_selected(dates[idx + 1])
        else:
            QMessageBox.information(self, "Крайняя дата", "Это самая поздняя дата с данными.")

    def toggle_play(self):
        if self.is_playing:
            self.play_timer.stop()
            self.btn_play.setText("▶")
            self.is_playing = False
        else:
            if not self.frames: return
            self.play_timer.start()
            self.btn_play.setText("⏸")
            self.is_playing = True

    def next_frame(self):
        if not self.frames: return
        idx = (self.current_frame_index + 1) % len(self.frames)
        self.slider_time.setValue(idx)

    def on_frame_slider_changed(self, val):
        self.current_frame_index = val
        self.lbl_time.setText(f"Кадр {val+1}/{len(self.frames)}")
        self.load_frame(self.current_frame_index)

    def load_frame(self, index):
        if index < 0 or index >= len(self.frames): return
        # In actual app we would load self.frames[index]
        # self.load_image(self.frames[index])
        # For demo, creating an empty dark pixmap
        pixmap = QPixmap(800, 600)
        pixmap.fill(QColor(0, 0, 0))
        self.set_image_to_canvas(pixmap)
        
    def load_image(self, path):
        self.current_image_path = path
        if path.lower().endswith(('.fits', '.fit')):
            self.load_fits(path)
        else:
            self.load_standard(path)

    def load_standard(self, path):
        pixmap = QPixmap(path)
        self.canvas.wcs = None
        self.set_image_to_canvas(pixmap)

    def load_fits(self, path):
        if not HAS_FITS:
            QMessageBox.warning(self, "Ошибка", "Установите библиотеки:\npip install numpy astropy matplotlib")
            return
            
        try:
            with fits.open(path) as hdul:
                hdu = None
                for h in hdul:
                    if h.data is not None and getattr(h.data, 'ndim', 0) >= 2:
                        hdu = h
                        break
                        
                if hdu is None:
                    raise ValueError("Не найдено изображение в FITS файле.")
                
                data = hdu.data
                header = hdu.header
                
                while data.ndim > 2:
                    data = data[0]
                    
                self.canvas.wcs = WCS(header)
                
                data = np.nan_to_num(data)
                vmin = np.nanpercentile(data, 0.5)
                vmax = np.nanpercentile(data, 99.5)
                
                if vmin == vmax:
                    vmin = np.min(data)
                    vmax = np.max(data)
                
                data = np.clip(data, vmin, vmax)
                if vmax - vmin != 0:
                    data = (data - vmin) / (vmax - vmin)
                
                cmap = plt.get_cmap('afmhot')
                colored_data = cmap(data)
                
                colored_data = (colored_data * 255).astype(np.uint8)
                colored_data = np.flipud(colored_data)
                
                height, width, channels = colored_data.shape
                image = QImage(colored_data.tobytes(), width, height, width * channels, QImage.Format.Format_RGBA8888)
                pixmap = QPixmap.fromImage(image)
                self.set_image_to_canvas(pixmap)
                
        except Exception as e:
            QMessageBox.critical(self, "Ошибка загрузки FITS", str(e))
        
    def _add_brush(self, name, b_id, color):
        btn = QPushButton(name)
        btn.setProperty("toolColor", color)
        btn.setProperty("toolId", b_id)
        btn.setProperty("toolName", name)
        btn.setMinimumHeight(40)
        btn.clicked.connect(lambda: self._on_brush_clicked(btn))
        self.brushes_layout.addWidget(btn)
        self.brush_buttons.append(btn)
        
    def _on_brush_clicked(self, active_btn):
        color = active_btn.property("toolColor")
        tool_id = active_btn.property("toolId")
        tool_name = active_btn.property("toolName")
        
        self.canvas.current_color = color
        self.canvas.current_tool_id = tool_id
        self.canvas.current_tool_name = tool_name
        self.btn_draw.setChecked(True)
        self.canvas.set_mode("draw")
        
        bg_col = "#2563eb" if self.current_theme == "light" else "#0066cc"
        bg_idle = "#ffffff" if self.current_theme == "light" else "#2a2d35"
        txt_act = "#ffffff"
        txt_idle = "#374151" if self.current_theme == "light" else "#e2e2e5"
        
        for btn in self.brush_buttons:
            c_hex = btn.property("toolColor").name()
            if btn == active_btn:
                btn.setStyleSheet(f"text-align: left; padding: 10px; border-left: 8px solid {c_hex}; background-color: {bg_col}; color: {txt_act}; border-radius: 6px;")
            else:
                btn.setStyleSheet(f"text-align: left; padding: 10px; border-left: 8px solid {c_hex}; background-color: {bg_idle}; color: {txt_idle}; border-radius: 6px;")

    def change_mode(self, btn):
        if btn == self.btn_pan:
            self.canvas.set_mode("pan")
        else:
            self.canvas.set_mode("draw")

    def on_border_change(self, val):
        self.canvas.border_width = val
        self.canvas.update_styles()

    def on_alpha_change(self, val):
        self.canvas.fill_opacity = val
        self.canvas.update_styles()

    def upload_to_server(self):
        try:
            import requests
            # Simulate a request
            # response = requests.post("https://example.com/upload", json=data)
            
            # Since this is simulated, we'll pretend it has no connection or succeeds.
            choice = QMessageBox.question(self, "Загрузка на сервер", "Отправить данные на сервер ИСЗФ?")
            if choice == QMessageBox.StandardButton.Yes:
                QMessageBox.information(self, "Успех", "Данные успешно загружены на сервер!")
        except Exception:
            QMessageBox.warning(self, "Ошибка соединения", "Нет связи с сервером. Сохранение локально...")
            self.export_annotations()

    def export_annotations(self):
        if not self.scene.sceneRect().isValid():
            return
            
        default_name = "annotations.json"
        if getattr(self, "current_image_path", None):
            base_name, _ = os.path.splitext(os.path.basename(self.current_image_path))
            default_name = f"{base_name}.json"
            
        path, _ = QFileDialog.getSaveFileName(self, "Сохранить разметку", default_name, "JSON Files (*.json)")
        if not path:
            return
            
        annotations = []
        for item in self.canvas.history:
            tool_id = item.data(1)
            tool_name = item.data(2)
            poly = item.polygon()
            
            arcsec_points = []
            pixel_points = []
            
            for i in range(poly.count()):
                pt = poly.at(i)
                px, py = float(pt.x()), float(pt.y())
                pixel_points.append([px, py])
                
                if self.canvas.wcs and HAS_FITS:
                    try:
                        hits_y = self.scene.sceneRect().height() - 1 - py
                        world = self.canvas.wcs.wcs_pix2world([[px, hits_y]], 0)
                        tx, ty = float(world[0][0]), float(world[0][1])
                        arcsec_points.append([tx * 3600.0, ty * 3600.0])
                    except Exception:
                        pass
            
            ann = {
                "class_id": tool_id,
                "class_name": tool_name,
                "pixels": pixel_points
            }
            if arcsec_points and len(arcsec_points) == len(pixel_points):
                ann["arcsec"] = arcsec_points
                
            annotations.append(ann)

        saved_base_name, _ = os.path.splitext(os.path.basename(path))

        data = {
            "image_file": f"{saved_base_name}.jpg",
            "original_file": os.path.basename(self.current_image_path) if getattr(self, "current_image_path", None) else "",
            "annotations": annotations
        }

        try:
            with open(path, 'w', encoding='utf-8') as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
            QMessageBox.information(self, "Успех", f"Координаты сохранены в {os.path.basename(path)}")
        except Exception as e:
            QMessageBox.critical(self, "Ошибка сохранения", str(e))

    def show_tutorial(self):
        tut_msg = QMessageBox(self)
        tut_msg.setWindowTitle("📖 Руководство пользователя")
        tut_msg.setText(
            "<h3>Дорогая, вот как этим пользоваться:</h3>"
            "<ol>"
            "<li>На первом экране выбери дату из доступных (выделены зеленым).</li>"
            "<li>Откроется редактор снимков за этот день. Снизу можно листать кадры или запустить проигрывание ▶.</li>"
            "<li>Слева выбери нужную кисточку (например, 'Протуберанец').</li>"
            "<li>Обведи контур прямо на холсте.</li>"
            "<li>Если нужно переместить картинку, нажми '✋ Двигать'.</li>"
            "<li>После завершения нажми <b>'☁️ Загрузить на сервер'</b>. "
            "Если интернета нет, выскочит ошибка и предложит сохранить в .json файлик.</li>"
            "</ol>"
        )
        tut_msg.setIcon(QMessageBox.Icon.Information)
        tut_msg.exec()

    def toggle_theme(self):
        self.current_theme = "light" if self.current_theme == "dark" else "dark"
        self.apply_theme()
        
    def apply_theme(self):
        DARK_THEME = """
        QWidget { background-color: #1a1b20; color: #e2e2e5; font-family: 'Segoe UI', Arial, sans-serif; }
        QPushButton { background-color: #2a2d35; border: 1px solid #3c404b; border-radius: 8px; padding: 6px; font-weight: bold; }
        QPushButton:hover { background-color: #3b3f4a; border-color: #505563; }
        QPushButton:pressed { background-color: #1e2026; }
        QPushButton:checked { background-color: #0066cc; border-color: #005bb5; color: white; }
        QSlider::groove:horizontal { border: 1px solid #3c404b; height: 6px; background: #2a2d35; border-radius: 3px; }
        QSlider::handle:horizontal { background: #0066cc; border: None; width: 14px; height: 14px; margin: -4px 0; border-radius: 7px; }
        QSlider::handle:horizontal:hover { background: #007bf5; }
        """
        LIGHT_THEME = """
        QWidget { background-color: #f3f4f6; color: #1f2937; font-family: 'Segoe UI', Arial, sans-serif; }
        QPushButton { background-color: #ffffff; border: 1px solid #d1d5db; border-radius: 8px; padding: 6px; font-weight: bold; color: #374151; }
        QPushButton:hover { background-color: #f9fafb; border-color: #9ca3af; }
        QPushButton:pressed { background-color: #e5e7eb; }
        QPushButton:checked { background-color: #2563eb; border-color: #1d4ed8; color: white; }
        QSlider::groove:horizontal { border: 1px solid #d1d5db; height: 6px; background: #e5e7eb; border-radius: 3px; }
        QSlider::handle:horizontal { background: #2563eb; border: None; width: 14px; height: 14px; margin: -4px 0; border-radius: 7px; }
        QSlider::handle:horizontal:hover { background: #3b82f6; }
        """
        if self.current_theme == "dark":
            self.setStyleSheet(DARK_THEME)
            self.side_panel.setStyleSheet("background-color: #1a1b20;")
            self.canvas.setStyleSheet("background-color: #0d0f12;")
            self.coords_label.setStyleSheet("background-color: rgba(0,0,0,0.7); color: #00ffcc; font-family: monospace; font-size: 13px; padding: 6px;")
        else:
            self.setStyleSheet(LIGHT_THEME)
            self.side_panel.setStyleSheet("background-color: #f3f4f6;")
            self.canvas.setStyleSheet("background-color: #e5e7eb;")
            self.coords_label.setStyleSheet("background-color: rgba(255,255,255,0.7); color: #0066cc; font-family: monospace; font-size: 13px; padding: 6px;")
            
        self.btn_draw.click()

    def update_coords(self, x, y):
        self.coords_label.setText(f"Пиксели: Px={int(x)}, Py={int(y)}")

    def set_image_to_canvas(self, pixmap):
        self.scene.clear()
        self.canvas.history.clear()
        self.pixmap_item = self.scene.addPixmap(pixmap)
        rect = self.pixmap_item.boundingRect()
        self.scene.setSceneRect(rect)
        self.canvas.fitInView(rect, Qt.AspectRatioMode.KeepAspectRatio)

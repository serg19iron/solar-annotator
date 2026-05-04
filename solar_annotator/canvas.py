from PyQt6.QtWidgets import QGraphicsView
from PyQt6.QtGui import QPainter, QColor, QPen, QBrush, QPainterPath
from PyQt6.QtCore import Qt, QPointF, pyqtSignal

class CanvasView(QGraphicsView):
    mouse_coords_changed = pyqtSignal(float, float)

    def __init__(self, scene, parent=None):
        super().__init__(scene, parent)
        self.setRenderHint(QPainter.RenderHint.Antialiasing)
        self.setViewportUpdateMode(QGraphicsView.ViewportUpdateMode.FullViewportUpdate)
        
        self.setTransformationAnchor(QGraphicsView.ViewportAnchor.AnchorUnderMouse)
        self.setResizeAnchor(QGraphicsView.ViewportAnchor.AnchorUnderMouse)
        self.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
        self.setVerticalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
        self.setDragMode(QGraphicsView.DragMode.NoDrag)
        self.setStyleSheet("border: none; background-color: transparent;")
        self.setMouseTracking(True) 

        self.mode = "draw"
        self.current_color = QColor(0, 255, 0)
        self.current_tool_id = "active"
        self.current_tool_name = "Активная область"
        self.border_width = 2
        self.fill_opacity = 40
        self.wcs = None
        
        self.drawing = False
        self.current_path = QPainterPath()
        self.path_item = None
        self.history = []

    def set_mode(self, mode):
        self.mode = mode
        if mode == "pan":
            self.setDragMode(QGraphicsView.DragMode.ScrollHandDrag)
        else:
            self.setDragMode(QGraphicsView.DragMode.NoDrag)

    def update_styles(self):
        for item in self.history:
            color = item.data(0)
            pen = QPen(color, self.border_width)
            brush_color = QColor(color)
            brush_color.setAlpha(int(self.fill_opacity * 2.55))
            item.setPen(pen)
            item.setBrush(QBrush(brush_color))

    def wheelEvent(self, event):
        zoom_in_factor = 1.15
        zoom_out_factor = 1.0 / zoom_in_factor
        if event.angleDelta().y() > 0:
            self.scale(zoom_in_factor, zoom_in_factor)
        else:
            self.scale(zoom_out_factor, zoom_out_factor)

    def mousePressEvent(self, event):
        if self.mode == "pan" or event.button() != Qt.MouseButton.LeftButton:
            super().mousePressEvent(event)
            return

        self.drawing = True
        pos = self.mapToScene(event.pos())
        pixmap_rect = self.sceneRect()
        x = max(0, min(pos.x(), pixmap_rect.width()))
        y = max(0, min(pos.y(), pixmap_rect.height()))
        clamped_pos = QPointF(x, y)

        self.current_path = QPainterPath()
        self.current_path.moveTo(clamped_pos)
        
        pen = QPen(self.current_color, self.border_width, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap, Qt.PenJoinStyle.RoundJoin)
        self.path_item = self.scene().addPath(self.current_path, pen, QBrush(Qt.BrushStyle.NoBrush))
        self.path_item.setZValue(1)

    def mouseMoveEvent(self, event):
        pos = self.mapToScene(event.pos())
        pixmap_rect = self.sceneRect()
        x = max(0, min(pos.x(), pixmap_rect.width()))
        y = max(0, min(pos.y(), pixmap_rect.height()))
        clamped_pos = QPointF(x, y)
        self.mouse_coords_changed.emit(x, y)

        if self.drawing and self.path_item:
            self.current_path.lineTo(clamped_pos)
            self.path_item.setPath(self.current_path)
        
        super().mouseMoveEvent(event)

    def mouseReleaseEvent(self, event):
        if self.drawing and event.button() == Qt.MouseButton.LeftButton:
            self.drawing = False
            if self.path_item:
                self.scene().removeItem(self.path_item)
                self.path_item = None
                self.current_path.closeSubpath()
                polygon = self.current_path.toFillPolygon()
                
                if polygon.count() > 2:
                    pen = QPen(self.current_color, self.border_width, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap, Qt.PenJoinStyle.RoundJoin)
                    brush_color = QColor(self.current_color)
                    brush_color.setAlpha(int(self.fill_opacity * 2.55))
                    
                    poly_item = self.scene().addPolygon(polygon, pen, QBrush(brush_color))
                    poly_item.setZValue(1)
                    poly_item.setData(0, self.current_color)
                    poly_item.setData(1, self.current_tool_id)
                    poly_item.setData(2, self.current_tool_name)
                    self.history.append(poly_item)
        super().mouseReleaseEvent(event)

    def undo(self):
        if self.history:
            item = self.history.pop()
            self.scene().removeItem(item)

    def clear_all(self):
        for item in self.history:
            self.scene().removeItem(item)
        self.history.clear()
